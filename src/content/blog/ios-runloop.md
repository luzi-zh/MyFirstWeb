---
title: '深入理解 iOS RunLoop：底层结构、Mode 切换与运行流程'
description: '从 NSRunLoop 与 CFRunLoop 源码出发，详解 RunLoop 与线程的一一对应关系、Mode/Source/Observer/Timer 底层结构体，以及完整的休眠与唤醒循环流程。'
pubDate: 2026-11-23
category: 'iOS底层'
tags: ['iOS', 'Objective-C', 'RunLoop', '底层原理']
featured: true
cover: '/images/covers/cover-sparse-flow.jpg'
---

## 一、认识Runloop

**1. 什么是Runloop**

一般来说，一个线程一次只能执行一个任务，执行完成后线程就会退出。而Runloop让线程能随时处理事件但并不退出；

实现这种模型的关键点在于：管理事件/消息，让线程在没有处理消息时休眠以避免资源占用、在有消息到来时立刻被唤醒。

**2.Runloop作用**

1. 保持程序持续运行：主线程的runloop保证了主线程不会被销毁，也保证了程序的持续运行
2. 处理APP中的各种事件(如：触摸事件、定时事件、Selector事件)
3. 节省CPU资源，提高程序性能

## 二、Runloop底层

### Runloop代码层级

1. `NSRunloop`:最上层的NSRunloop层是对`CFRunloop`的一个封装；
2. `CFRunloop`:真正干事的一层；
3. `系统层`:低层实现用到GCD，mach kernel(是苹果的内核，比如runloop的睡眠与唤醒就是其来实现)；

### Runloop入口

在OC代码中，Runloop是由系统默认开启的

```objc
int main(int argc, char * argv[]) {
  @autoreleasepool {
    return UIAppicationMain(argc, argv, nil, NSStringFromClass([AppDelegate class]));
  }
}
```

观察CFRunloopRun源码，可以发现就是一个`do...while`循环

```objc
void CFRunLoopRun(void) {    /* DOES CALLOUT */
    int32_t result;
    do {
        result = CFRunLoopRunSpecific(CFRunLoopGetCurrent(), kCFRunLoopDefaultMode, 1.0e10, false);
        CHECK_FOR_FORK();
    } while (kCFRunLoopRunStopped != result && kCFRunLoopRunFinished != result);
}

```

### Runloop与线程

不能直接创建Runloop，它只提供了两个自动获取的函数：`CFRunloopGetMain()`和`CFRunLoopGetCurrent()`

内部逻辑大致情况：

```objc
// 获得当前线程的RunLoop对象，内部调用_CFRunLoopGet0函数
CFRunLoopRef CFRunLoopGetCurrent(void) {
    CHECK_FOR_FORK();
    CFRunLoopRef rl = (CFRunLoopRef)_CFGetTSD(__CFTSDKeyRunLoop);
    if (rl) return rl;
    return _CFRunLoopGet0(pthread_self());
}

// 查看_CFRunLoopGet0方法
CF_EXPORT CFRunLoopRef _CFRunLoopGet0(pthread_t t) {
    // 如果为空则t设置为主线程
    if (pthread_equal(t, kNilPthreadT)) {
    t = pthread_main_thread_np();
    }
    __CFLock(&loopsLock);
    // 如果不存在runloop，则创建
    if (!__CFRunLoops) {
        __CFUnlock(&loopsLock);
    CFMutableDictionaryRef dict = CFDictionaryCreateMutable(kCFAllocatorSystemDefault, 0, NULL, &kCFTypeDictionaryValueCallBacks);
    // 根据传入的主线程获取主线程对应的RunLoop
    CFRunLoopRef mainLoop = __CFRunLoopCreate(pthread_main_thread_np());
    // 保存主线程 将主线程-key和RunLoop-Value保存到字典中
    CFDictionarySetValue(dict, pthreadPointer(pthread_main_thread_np()), mainLoop);
    if (!OSAtomicCompareAndSwapPtrBarrier(NULL, dict, (void * volatile *)&__CFRunLoops)) {
        CFRelease(dict);
    }
    CFRelease(mainLoop);
        __CFLock(&loopsLock);
    }
    
    // 从字典里面拿，将线程作为key从字典里获取一个loop
    CFRunLoopRef loop = (CFRunLoopRef)CFDictionaryGetValue(__CFRunLoops, pthreadPointer(t));
    __CFUnlock(&loopsLock);
    
    // 如果loop为空，则创建一个新的loop，所以runloop会在第一次获取的时候创建
    if (!loop) {  
    CFRunLoopRef newLoop = __CFRunLoopCreate(t);
        __CFLock(&loopsLock);
    loop = (CFRunLoopRef)CFDictionaryGetValue(__CFRunLoops, pthreadPointer(t));
    
    // 创建好之后，以线程为key runloop为value，一对一存储在字典中，下次获取的时候，则直接返回字典内的runloop
    if (!loop) { 
        CFDictionarySetValue(__CFRunLoops, pthreadPointer(t), newLoop);
        loop = newLoop;
    }
        // do not release run loops inside the loopsLock, because CFRunLoopDeallocate may end up taking it
        __CFUnlock(&loopsLock);
    //线程结束是销毁loop
    CFRelease(newLoop);
    }
    // 如果传入线程和当前线程相同
    if (pthread_equal(t, pthread_self())) {
        // 注册一个回调，当线程销毁时，顺便也销毁对应的RunLoop
        _CFSetTSD(__CFTSDKeyRunLoop, (void *)loop, NULL);
        if (0 == _CFGetTSD(__CFTSDKeyRunLoopCntr)) {
            _CFSetTSD(__CFTSDKeyRunLoopCntr, (void *)(PTHREAD_DESTRUCTOR_ITERATIONS-1), (void (*)(void *))__CFFinalizeRunLoop);
        }
    }
    return loop;
}

```

我们可以看出线程与Runloop之间是一一对应的，他们存在一个字典中，所以我们创建子线程runloop时只需要在子线程获取当前线程的Runloop对象[SNRunloop currentRunloop];

当通过调用`[NSRunLoop currentRunLoop]`;方法获取RunLoop时，会先看一下字典里有没有子线程对应的RunLoop，如果有则直接返回RunLoop，如果没有则会创建一个，并将与之对应的子线程存入字典中。当线程结束时，RunLoop会被销毁。

runloop与线程的关系：

1. 每条线程都有唯一与之对应的Runloop对象
2. Runloop保存在一个全局Dictionary里，线程作为key，Runloop作为value
3. 主线程的Runloop自动创建好了，子线程的Runloop需要主动创建
4. Runloop在第一次获取时创建，在线程结束时销毁

## Runloop底层结构

### CFRunLoopRef

```objc
typedef struct __CFRunLoop * CFRunLoopRef;

struct __CFRunLoop
{
    // CoreFoundation 中的 runtime 基础信息
    CFRuntimeBase _base;
    // 针对获取 mode 列表操作的锁
    pthread_mutex_t _lock; /* locked for accessing mode list */
    // 唤醒端口
    __CFPort _wakeUpPort;  // used for CFRunLoopWakeUp
    // 是否使用过
    Boolean _unused;
    // runloop 运行会重置的一个数据结构
    volatile _per_run_data *_perRunData; // reset for runs of the run loop
    // runloop 所对应线程
    pthread_t _pthread;
    uint32_t _winthread;
    // 存放 common mode 的集合
    CFMutableSetRef _commonModes;
    // 存放 common mode item 的集合
    CFMutableSetRef _commonModeItems;
    // runloop 当前所在 mode
    CFRunLoopModeRef _currentMode;
    // 存放 mode 的集合
    CFMutableSetRef _modes;
    
    // runloop 内部 block 链表表头指针
    struct _block_item *_blocks_head;
    // runloop 内部 block 链表表尾指针
    struct _block_item *_blocks_tail;
    // 运行时间点
    CFAbsoluteTime _runTime;
    // 休眠时间点
    CFAbsoluteTime _sleepTime;
    CFTypeRef _counterpart;
};

// 每次 RunLoop 运行后会重置
typedef struct _per_run_data
{
    uint32_t a;
    uint32_t b;
    uint32_t stopped;   // runloop 是否停止
    uint32_t ignoreWakeUps; // runloop 是否已唤醒
} _per_run_data;

// 链表节点
struct _block_item
{
    // 指向下一个 _block_item
    struct _block_item *_next;
    // 要么是 string 类型，要么是集合类型，也就是说一个 block 可能对应单个或多个 mode
    CFTypeRef _mode; // CFString or CFSet
    // 存放的真正要执行的 block
    void (^_block)(void);
};

};

```

可以看出RunLoop是一个结构体对象，其中主要的变量：

`CFRunLoopModeRef _currentMode`:runloop当前所在的mode

`CFMutableSetRef _modes`:存放mode的集合

* Runloop可以有多个mode对象

* Runloop在同一时间只能且必须在某一种特定的Mode下面Run，更换Mode时，必须要停止当前的Loop，然后重启新的Loop，重启的意思是退出当前的while循环，然后重新设置一个新的while

### CFRunLoopModeRef

CFRunLoopModeRef是指向__CFRunLoopMode结构体的指针，结构体源码

```objc
typedef struct __CFRunLoopMode *CFRunLoopModeRef;

struct __CFRunLoopMode
{
    // CoreFoundation 中的 runtime 基础信息
    CFRuntimeBase _base;
    // 互斥锁，加锁前需要 runloop 先加锁
    pthread_mutex_t _lock; /* must have the run loop locked before locking this */
    // mode 的名称
    CFStringRef _name;
    // mode 是否停止
    Boolean _stopped;
    char _padding[3];
    // source0
    CFMutableSetRef _sources0;
    // source1
    CFMutableSetRef _sources1;
    // observers
    CFMutableArrayRef _observers;
    // timers
    CFMutableArrayRef _timers;
    CFMutableDictionaryRef _portToV1SourceMap;
    // port 的集合
    __CFPortSet _portSet;
    // observer 的 mask
    CFIndex _observerMask;
    // 如果定义了 GCD 定时器
#if USE_DISPATCH_SOURCE_FOR_TIMERS
    // GCD 定时器
    dispatch_source_t _timerSource;
    // 队列
    dispatch_queue_t _queue;
    // 当 GCD 定时器触发时设置为 true
    Boolean _timerFired; // set to true by the source when a timer has fired
    Boolean _dispatchTimerArmed;
#endif
// 如果使用 MK_TIMER
#if USE_MK_TIMER_TOO
    // MK_TIMER 的 port
    mach_port_t _timerPort;
    Boolean _mkTimerArmed;
#endif
#if DEPLOYMENT_TARGET_WINDOWS
    DWORD _msgQMask;
    void (*_msgPump)(void);
#endif
    // 定时器软临界点
    uint64_t _timerSoftDeadline; /* TSR */
    // 定时器硬临界点
    uint64_t _timerHardDeadline; /* TSR */
};


```

可以发现mode包含_sources0, _sources1两个集合和 _observers, _timers两个数组

一个mode可以包含多种items模式

### CFRunLoopSourceRef

`CFRunLoopSourceRef`是事件源（输入源），其分为`source0`和`source1`两个。

- `source0`：处理App内部事件，App自己负责管理（触发），如`UIEvent`，`CFSocket`等；
- `source1`：由Runloop和内核管理，`mach port`驱动，如CFMachPort（轻量级的进程间通信的方式，NSPort就是对它的封装，还有Runloop的睡眠和唤醒就是通过它来做的），`CFMessagePort`；

```objc
typedef struct __CFRunLoopSource * CFRunLoopSourceRef;

struct __CFRunLoopSource
{
    // CoreFoundation 中的 runtime 基础信息
    CFRuntimeBase _base;
    uint32_t _bits;
    // 互斥锁
    pthread_mutex_t _lock;
    // source 的优先级，值为小，优先级越高
    CFIndex _order; /* immutable */
    // runloop 集合
    CFMutableBagRef _runLoops;
    // 一个联合体，说明 source 要么为 source0，要么为 source1
    union {
        CFRunLoopSourceContext version0;  /* immutable, except invalidation */
        CFRunLoopSourceContext1 version1; /* immutable, except invalidation */
    } _context;
};

typedef struct {
    CFIndex version;
    // source 的信息
    void *  info;
    const void *(*retain)(const void *info);
    void    (*release)(const void *info);
    CFStringRef (*copyDescription)(const void *info);
    // 判断 source 相等的函数
    Boolean (*equal)(const void *info1, const void *info2);
    CFHashCode  (*hash)(const void *info);
    void    (*schedule)(void *info, CFRunLoopRef rl, CFStringRef mode);
    void    (*cancel)(void *info, CFRunLoopRef rl, CFStringRef mode);
    // source 要执行的任务块
    void    (*perform)(void *info);
} CFRunLoopSourceContext;


```

### CFRunLoopObserverRef

`CFRunLoopObserverRef`是观察者，每个Observer都包含了一个回调(函数指针)，当RunLoop的状态发生变化时，观察者就能通过回调接受到这个变化。主要是用来向外界报告Runloop当前的状态的更改。

```objc
typedef CF_OPTIONS(CFOptionFlags, CFRunLoopActivity) {
    kCFRunLoopEntry = (1UL << 0),// 即将进入Loop
    kCFRunLoopBeforeTimers = (1UL << 1),// 即将处理Timer
    kCFRunLoopBeforeSources = (1UL << 2),// 即将处理Source
    kCFRunLoopBeforeWaiting = (1UL << 5),// 即将进入休眠
    kCFRunLoopAfterWaiting = (1UL << 6),// 刚从休眠中唤醒
    kCFRunLoopExit = (1UL << 7),// 即将退出Loop
    kCFRunLoopAllActivities = 0x0FFFFFFFU // 所有事件
};

```

### CFRunLoopTimerRef

`CFRunLoopTimerRef` 是基于时间的触发器，它和NSTimer是toll-free bridged的，可以混用。其包含一个时间长度和一个回调(函数指针)。

当其加入到RunLoop时，RunLoop会注册对应的时间点，当时间点到时，RunLoop会被唤醒以执行那个回调。

```objc
// NSTimer 方式
NSTimer *timer = [NSTimer timerWithTimeInterval:1.0 
                                         target:self 
                                       selector:@selector(timerFired) 
                                       userInfo:nil 
                                        repeats:YES];
[[NSRunLoop currentRunLoop] addTimer:timer forMode:NSRunLoopCommonModes];

// CFRunLoopTimer 方式
CFRunLoopTimerRef timer = CFRunLoopTimerCreateWithHandler(
    kCFAllocatorDefault, 
    CFAbsoluteTimeGetCurrent(), 
    1.0,  // 间隔
    0, 
    0, 
    ^(CFRunLoopTimerRef timer) {
        NSLog(@"Timer fired");
    }
);
CFRunLoopAddTimer(CFRunLoopGetCurrent(), timer, kCFRunLoopCommonModes);
```

## RunLoop的Mode

```objc
1. kCFRunLoopDefaultMode：App的默认Mode，通常主线程是在这个Mode下运行
2. UITrackingRunLoopMode：界面跟踪 Mode，用于 ScrollView 追踪触摸滑动，保证界面滑动时不受其他 Mode 影响
3. UIInitializationRunLoopMode: 在刚启动 App 时第进入的第一个 Mode，启动完成后就不再使用，会切换到kCFRunLoopDefaultMode
4. GSEventReceiveRunLoopMode: 接受系统事件的内部 Mode，通常用不到
5. kCFRunLoopCommonModes: 这是一个占位用的Mode，作为标记kCFRunLoopDefaultMode和UITrackingRunLoopMode用，并不是一种真正的Mode 

```

当我们使用NSTimer每一段时间执行一些事情时滑动UIScrollView，NSTimer就会暂停，当我们停止滑动以后，NSTimer又会重新恢复的情况，这是由于`RunloopMode`必须在同一个模式下跑。

主线程的 RunLoop 里有两个预置的 Mode：`kCFRunLoopDefaultMode` 和 `UITrackingRunLoopMode`。这两个 Mode 都已经被标记为”Common”属性。`DefaultMode` 是 App 平时所处的状态，`TrackingRunLoopMode`是追踪 ScrollView 滑动时的状态。当你创建一个 Timer 并加到 DefaultMode 时，Timer 会得到重复回调，但此时滑动一个TableView时，RunLoop 会将 mode 切换为 `TrackingRunLoopMode`，这时 Timer 就不会被回调，并且也不会影响到滑动操作。

这时你需要一个 Timer，在两个 Mode 中都能得到回调，一种办法就是将这个 Timer 分别加入这两个 Mode。还有一种方式，就是将 Timer 加入到顶层的 RunLoop 的 `“commonModeItems”` 中`。”commonModeItems”` 被 RunLoop 自动更新到所有具有”Common”属性的 Mode 里去。

一个 Mode 可以将自己标记为”Common”属性（通过将其 ModeName 添加到 RunLoop 的 “commonModes” 中）。每当 RunLoop 的内容发生变化时，RunLoop 都会自动将 _commonModeItems 里的 Source/Observer/Timer 同步到具有 “Common” 标记的所有Mode里。

## RunLoop运行流程

每一次 RunLoop 循环，严格按下面顺序执行：

1. **kCFRunLoopEntry：通知 Observer，RunLoop 即将进入循环**

> 一轮循环的起点，标记 RunLoop 正式启动，主线程 App 启动后就会走到这个状态。内部会创建本轮循环对应的自动释放池。

2. **kCFRunLoopBeforeTimers：通知 Observer，即将处理 Timer** 遍历当前 Mode 下所有 Timer，判断是否到达触发时间，准备执行 Timer 回调。

3. **kCFRunLoopBeforeSources：通知 Observer，即将处理 Source 事件** 同时执行通过`CFRunLoopPerformBlock`提交的 Block 任务。

4. **处理 Source0 事件** 执行已经标记为待处理的 Source0 回调（触摸、App 内部自定义事件）；Source0 处理完毕后，会再执行一遍待执行 Block。

> Source0 不会自动唤醒线程，需要其他手段唤醒 RunLoop 之后才会被执行。

5. **检查 Source1，如有就绪事件直接跳转唤醒后处理逻辑** 如果 Source1（内核 port）已经有消息到达，不进入休眠，直接跳到第 8 步，处理事件。

6. **kCFRunLoopBeforeWaiting：通知 Observer，线程即将进入休眠** 休眠前释放旧的自动释放池。

7. **线程休眠，调用 mach_msg 陷入内核等待唤醒** 线程挂起，不再占用 CPU，等待下面任意一种条件触发唤醒：

- Source1 端口收到内核消息；
- Timer 计时到期；
- RunLoop 设置的超时时间到达；
- 外部主动调用`CFRunLoopWakeUp`手动唤醒。

8. **kCFRunLoopAfterWaiting：通知 Observer，线程刚刚被唤醒** 线程从内核态切回用户态，RunLoop 恢复执行。

9. **处理唤醒带来的事件源**

- 如果是**Timer 唤醒**：执行 Timer 回调，完成后回到步骤 2，开启新一轮循环；
- 如果是**Source1 内核事件唤醒**：分发 port 消息，执行 Source1 回调；
- 如果是**手动唤醒**：没有事件需要处理，直接回到步骤 2 继续循环。

> 注意：Source1 收到消息后，部分系统事件会包装成 Source0 事件交给上层处理（例如屏幕触摸）。

10. **kCFRunLoopExit：通知 Observer，RunLoop 即将退出** 当调用停止 RunLoop、超时退出时触发，一轮 RunLoop 正式结束。

```
进入Loop(Observer Entry)
    ↓
即将处理Timer(Observer BeforeTimers)
    ↓
即将处理Source(Observer BeforeSources)
    ↓
处理Source0 + 执行Block
    ↓
有就绪Source1? → 是 → 直接跳到【被唤醒】环节
    ↓否
即将休眠(Observer BeforeWaiting) → 释放自动释放池
    ↓
mach_msg 内核休眠，等待唤醒
    ↓
被唤醒(Observer AfterWaiting)
    ↓
根据唤醒源处理Timer / Source1 / 手动唤醒
    ↓
是否退出Loop?
    ├─否 → 回到第二步，开启下一轮循环
    └─是 → Observer Exit，退出RunLoop
```
