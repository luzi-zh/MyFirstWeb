---
title: 'iOS 内存管理底层原理：内存布局、Tagged Pointer、NONPOINTER_ISA 与 ARC'
description: '系统梳理 iOS 内存布局（栈区、堆区、DATA 区与代码段）、栈帧生命周期，以及 Tagged Pointer、NONPOINTER_ISA、SideTable 与 ARC 引用计数源码原理。'
pubDate: 2026-11-25
category: 'iOS底层'
tags: ['iOS', 'Objective-C', '内存管理', 'ARC']
featured: true
cover: '/images/covers/cover-bayes-ink.jpg'
---

移动端的内存管理主要分为两种：GC(垃圾回收)的标记清除算法和苹果使用的引用计数方法

相对于GC标记清除算法，引用计数法可以及时回收计数为0的对象，减少查找次数，但是会有循环引用问题。当外部的变量强引用Block时，Block也会强引用外部的变量，就会出现循环引用。

## 内存布局

![iOS 内存布局](/images/posts/memory-layout.png)

在iOS内存中，从低地址开始到高地址，依次分为：程序区域、数据区域、堆区、栈区。其中程序区域主要是代码段，数据区域包括数据段和BSS段。

### 栈区

编译器自动分配，由系统管理，在不需要的时候自动清除。局部变量、函数参数存储在这里。栈区的内存地址一般是0x7开头,从高地址到底地址分配内存空间

每个线程都**独占一块栈内存**，主线程、子线程各自有自己的栈，互不干扰。 特点：

1. 大小固定、很小（iOS 主线程栈默认几 MB，子线程创建时可以指定栈大小）；
2. 自动管理，**编译器自动入栈、出栈，不需要手动 malloc/free**；
3. 存放：局部变量、函数参数、返回地址、寄存器备份、栈帧信息；
4. 分配速度极快，只需要移动栈指针，不需要找空闲内存；
5. 溢出风险：递归太深、大数组局部变量容易栈溢出 `stack overflow`。

函数栈 = 当前线程上**正在嵌套调用的所有函数的栈帧串联起来的整体**。

**栈帧**

**每一次函数调用，就单独开辟一个栈帧。** 一个栈帧就是这个函数这次调用的私有工作空间。

arm64 /x86_64 下有两个关键指针（寄存器）标记栈帧边界：

- **SP（栈指针）**：永远指向当前栈的栈顶（最低地址，栈向下增长）
- **FP（ 帧指针）**：指向当前栈帧的**起始位置（栈帧底部）**，用来寻址当前栈帧里的变量、参数

> FP 把栈切成一个个独立的栈帧，没有 FP 也能跑（omit frame pointer 优化，Release 经常开启，调试栈会不完整）

一个栈帧里面存什么：

1. **上一层 FP（旧的帧指针）**：形成链表，顺着 FP 就能回溯整个调用栈（FP → 上一个 FP → 上上个 FP… 直到 main）
2. **返回地址 LR**：函数执行完之后，CPU 要跳回去执行的指令地址（caller 里面下一行代码地址）
3. **需要备份的寄存器**：被这个函数占用、调用者后续还要用的寄存器（callee-saved 寄存器）
4. **函数入参（部分参数，超出寄存器传参的才放栈上）**
5. **本函数的局部变量**：基础类型 int、float、OC 对象指针 `id`、结构体等
   - 注意：**对象本体不在栈帧，只有指针在栈帧**
   - 局部 C 数组直接在栈帧上

栈帧生命周期：

1. 调用函数前：caller 准备参数；
2. 进入被调函数（callee）：开辟栈帧，保存 FP、LR，SP 下移；
3. 函数执行：读写自己栈帧里的局部变量；
4. return 之前：恢复寄存器；
5. return：SP 回退、FP 恢复成上一层，**整个栈帧直接废弃，内存自动回收**，不需要手动释放。

 栈帧的内存回收本质：**只是移动 SP/FP，不会清零内存，只是这块内存不再被认为有效**，后续新函数调用会直接覆盖。

**堆区**

 那些由`new`，`alloc`、`block`、`copy`创建的对象存储在这里，是由开发者管理的，需要告诉系统什么时候释放内存。ARC下编译器会自动在合适的时候释放内存，而在MRC下需要开发者手动释放。堆区的内存地址一般是0x6开头,从底地址到高地址分配内存空间

**_DATA区**

主要分为BSS(静态区)和数据段(常量区)

- BSS(静态区)：BSS段又称静态区，未初始化的全局变量，静态变量存放在这里。一旦初始化就会被回收，并且将数据转存到数据段中。
- 数据段(常量区)：数据段又称常量区，专门存放常量，直到程序结束的时候才会被回收。

**代码段**

用于存放程序运行时的代码，代码会被编译成二进制存进内存的程序代码区。程序结束时系统会自动回收存储在代码段中的数据。

## 内存优化方案

### Tagged Pointer

使用`Tagged Pointer`之前，如果声明一个`NSNumber *number = @10;`变量，需要一个占8字节的**指针**变量number，和一个占16字节的NSNumber**对象**，指针变量number指向NSNumber对象的地址。这样需要耗费24个字节内存空间。

而使用`Tagged Pointer`之后，NSNumber指针里面存储的数据变成了：`Tag + Data`，也就是将数据直接存储在了指针中。直接将数据10保存在**指针**变量number中，这样仅占用8个字节。

但是当指针不够存储数据时，就会使用动态分配内存的方式来存储数据。

在`Tagged Pointer`下，较小的值，不会调用set和get等方法，由于其值是直接存储在指针变量中的，所以可以直接修改。

`Tagged Pointer`是专⻔⽤来存储⼩的对象，例如`NSNumber`，`NSDate`等。

`Tagged Pointer`指针的值不再是地址了，⽽是真正的值。所以，实际上它不再是⼀个对象了，它只是⼀个披着对象⽪的普通变量⽽已。所以，它的内存并不存储在堆中，也不需要`malloc`和`free`。

### NONPOINTER_ISA

用 64 bit 存储一个内存地址显然是种浪费，毕竟很少有那么大内存的设备。于是可以优化存储方案，用一部分额外空间存储其他内容。isa 指针第一位为 1 即表示使用优化的 isa 指针。

```objc
union isa_t {
    isa_t() { }
    isa_t(uintptr_t value) : bits(value) { }

    Class cls;
    uintptr_t bits;
#if defined(ISA_BITFIELD)
    struct {
      uintptr_t nonpointer        : 1;                                         
      uintptr_t has_assoc         : 1;                                         
      uintptr_t has_cxx_dtor      : 1;                                         
      uintptr_t shiftcls          : 44; /*MACH_VM_MAX_ADDRESS 0x7fffffe00000*/ 
      uintptr_t magic             : 6;                                         
      uintptr_t weakly_referenced : 1;                                         
      uintptr_t deallocating      : 1;                                         
      uintptr_t has_sidetable_rc  : 1;                                         
      uintptr_t extra_rc          : 8
    };
#endif
};
```

![NONPOINTER_ISA 位域结构](/images/posts/nonpointer-isa.png)

### SideTable

在`NONPOINTER_ISA`中有两个成员变量`has_sidetable_rc`和`extra_rc`，当`extra_r`c的19位内存不够存储引用计数时`has_sidetable_rc`的值就会变为1，那么此时引用计数会存储在SideTable中。

`SideTable`s可以理解为一个全局的`hash数组`，里面存储了`SideTable`类型的数据，其长度为64，就是里面有64个SideTable。

```objc
struct SideTable {
    spinlock_t slock;
    RefcountMap refcnts;
    weak_table_t weak_table;
}

```

查看SideTable的源码，其3个成员变量，代表的意义如下：

- `spinlock_t`:自旋锁，用于上锁/解锁 SideTable。
- `RefcountMap`:用来存储OC对象的引用计数的 hash表(仅在未开启isa优化或在isa优化情况下isa_t的引用计数溢出时才会用到)。
- `weak_table_t`:存储对象弱引用指针的hash表。是OC中weak功能实现的核心数据结构。

## MRC与ARC

### MRC

在MRC时代，程序员需要手动的去管理内存，创建一个对象时，需要在set方法和get方法内部添加释放对象的代码。并且在对象的dealloc里面添加释放的代码。

```objc
@property (nonatomic, strong) Person *person;

- (void)setPerson:(Person *)person {
    if (_person != person) {
        [_person release];
        _person = [person retain];
    }
}

- (Person *) person {
    return _person;
}

```

### ARC

系统帮助我们做了`release`或者`autorelease`等事情。 ARC是`LLVM编译器`和`RunTime`协作的结果。其中LLVM编译器自动生成`release`、`reatin`、`autorelease`的代码，像`weak`弱引用这些则靠RunTime在运行时释放。

#### 引用计数

引用计数是一种内存管理技术，是指将资源（可以是对象、内存或磁盘空间等等）的**被引用次数**保存起来，当被引用次数**变为零**时就将其**释放**的过程。使用引用计数技术可以实现自动资源管理的目的。同时引用计数还可以指使用引用计数技术回收未使用资源的垃圾回收算法。

在iOS中，对象执行`reatin`等操作后，该对象的引用计数就会`+1`，调用`release`等操作后，改对象的引用计数就会`-1`

**引用计数规则**

关于引用计数的规则，可以总结如下：

1. 自己生成的对象，自己持有。（alloc,new,copy,mutableCopy等）
2. 非自己生成的对象，自己也能持有。（retain 等）
3. 不再需要自己持有的对象时释放。（release，dealloc 等）
4. 非自己持有的对象无法释放。

#### 原理

##### alloc与retainCount原理

`alloc`本身是只申请内存空间，不增加引用计数的。此时`isa`中`extra_rc`为0。

但是为什么我们打印`retainCount`时，显示的是1呢，我们通过查看源码可以发现`uintptr_t rc = 1 + bits.extra_rc;`其本身前面是会加一个常量1的，用来标记自己生成的对象的引用计数。

```objc
inline uintptr_t 
objc_object::rootRetainCount()
{
    if (isTaggedPointer()) return (uintptr_t)this;

    sidetable_lock();
    isa_t bits = LoadExclusive(&isa.bits);
    ClearExclusive(&isa.bits);
    if (bits.nonpointer) {
        uintptr_t rc = 1 + bits.extra_rc;
        if (bits.has_sidetable_rc) {
            rc += sidetable_getExtraRC_nolock();
        }
        sidetable_unlock();
        return rc;
    }

    sidetable_unlock();
    return sidetable_retainCount();
}

```

##### reatain原理

- TaggedPointer对象是不参与引用计数的
- 小概率如有`hasCustomRR`,会走消息发送

```objc
inline id objc_object::retain()
{
    assert(!isTaggedPointer());

    if (fastpath(!ISA()->hasCustomRR())) {
        return rootRetain();
    }

    return ((id(*)(objc_object *, SEL))objc_msgSend)(this, SEL_retain);
}
```

rootRetain方法处理：

判断当前对象是否一个`TaggedPointer`，如果是则返回。

判断isa是否经过NONPOINTER_ISA优化，如果未经过优化，则将引用计数存储在SideTable中。64位的设备不会进入到这个分支。

判断当前的设备是否正在析构。

将isa的bits中的`extra_rc`进行加1操作。

如果在`extra_rc`中已经存储满了，则调用`sidetable_addExtraRC_nolock`方法将一半的引用计数移存到SideTable中。

```objc
ALWAYS_INLINE id 
objc_object::rootRetain(bool tryRetain, bool handleOverflow)
{
    //如果是TaggedPointer 直接返回
    if (isTaggedPointer()) return (id)this;

    bool sideTableLocked = false;
    bool transcribeToSideTable = false;

    isa_t oldisa;
    isa_t newisa;

    do {
        transcribeToSideTable =false;
        oldisa = LoadExclusive(&isa.bits);
        newisa = oldisa;
        // 如果isa未经过NONPOINTER_ISA优化
        if (slowpath(!newisa.nonpointer)) {
            ClearExclusive(&isa.bits);
            if (!tryRetain && sideTableLocked) sidetable_unlock();
            if (tryRetain) return sidetable_tryRetain() ? (id)this : nil;
            else return sidetable_retain();//引用计数存储于SideTable中
        }
        // donot check newisa.fast_rr; we already called any RR overrides
        //检查对象是都正在析构
        if (slowpath(tryRetain && newisa.deallocating)) {
            ClearExclusive(&isa.bits);
            if (!tryRetain && sideTableLocked) sidetable_unlock();
            return nil;
        }
        uintptr_t carry;
        //isa的bits中的extra_rc进行加1
        newisa.bits = addc(newisa.bits, RC_ONE, 0, &carry);  // extra_rc++
        //如果bits的extra_rc已经存满了，则将其中的一半存储到sidetable中
        if (slowpath(carry)) {
            // newisa.extra_rc++ overflowed
            if (!handleOverflow) {
                ClearExclusive(&isa.bits);
                return rootRetain_overflow(tryRetain);
            }
            // Leave half of the retain counts inline and 
            // prepare to copy the other half to the side table.
            if (!tryRetain && !sideTableLocked) sidetable_lock();
            sideTableLocked = true;
            transcribeToSideTable = true;
            newisa.extra_rc = RC_HALF;//extra_rc置空一半的数值
            newisa.has_sidetable_rc = true;
        }
    } while (slowpath(!StoreExclusive(&isa.bits, oldisa.bits, newisa.bits)));

    if (slowpath(transcribeToSideTable)) {
        // Copy the other half of the retain counts to the side table.
        //将另外的一半引用计数存储到sidetable中
        sidetable_addExtraRC_nolock(RC_HALF);
    }

    if (slowpath(!tryRetain && sideTableLocked)) sidetable_unlock();
    return (id)this;
}

```
