---
title: 'iOS 多线程编程：GCD 信号量、栅栏函数、调度组与常用 API 实践'
description: '通过 Objective-C 代码示例详解 GCD 进阶用法，涵盖信号量 dispatch_semaphore、栅栏函数 dispatch_barrier、调度组 dispatch_group、延迟执行与单例 dispatch_once。'
pubDate: 2026-10-22
category: 'iOS开发'
tags: ['iOS', 'Objective-C', 'GCD', '多线程']
featured: true
cover: '/images/covers/cover-scroll-desk.jpg'
---

`GCD`除了基本的`dispatch_sync`和`dispatch_async`用法外，还有一些其他的用法，比如信号量，调度组，延时执行等等

## 信号量`dispatch_semaphore`

首先我们来看一段代码,a会输出什么数值

```objc
__block int a = 0;
while (a < 5) {
    dispatch_async(dispatch_get_global_queue(0, 0), ^{
        a++;
    });
}
NSLog(%d,a)

```

我们发现在主队列中有`while`任务`NSLog`任务，所以串行执行，必然是执行完`while`才会进行打印，如果没有里面`dispatch_async`任务，那么a必然是5。

但是我们知道`dispatch_async`是异步执行的并发队列，所以会开辟线程在进行`a++`操作，且这些线程操作的都是a的同一片内存空间，也就表示当一个线程执行完毕后，此时只在执行的线程上的a值都会变化，所以也就会存在返回的慢，而导致a大于5的情况。

### 信号量的使用

信号量的使用主要有3个API

1. `dispatch_semaphore_create(value)`：此方法是用来创建信号量，通常加锁的操作时，此时入参`0`。
2. `dispatch_semaphore_wait()`: 此方法是等待信号量，会对信号量`减1(value - 1)`，当信号量 `< 0`时，会阻塞当前线程，等待信号`（signal`），当信号量 `>= 0`时，会执行`wait`后面的代码。
3. `dispatch_semaphore_signal()`: 此方法是信号量`加1`，当信号量 `>= 0` 会执行`wait`之后的代码。

了解了信号量的使用时候，我们就可以很好的解决上面的问题了。我们只需要在要加锁的地方，使用`dispatch_semaphore_signal()`将信号量+1，等待其执行完a++，`dispatch_async`执行完毕后，在使用`dispatch_semaphore_wait()`将信号量-1，此时信号量为0，跳出此次阻塞

```objc
		__block int a = 0;
    dispatch_semaphore_t semaphore = dispatch_semaphore_create(0);
    while (a < 5) {
        dispatch_async(dispatch_get_global_queue(0, 0), ^{
            a++;
            dispatch_semaphore_signal(semaphore);
        });
        dispatch_semaphore_wait(semaphore, DISPATCH_TIME_FOREVER);
    }
    NSLog(@"%d",a);
```

## 栅栏函数`dispatch_barrier`

当我们有两组异步任务需要有先后顺序的执行的时候，使用栅栏函数可以很好的解决这个问题。

### 介绍

```objc
// 1. 同步栅栏：当前线程阻塞，等栅栏任务跑完才返回
void dispatch_barrier_sync(dispatch_queue_t queue, dispatch_block_t block);

// 2. 异步栅栏：提交栅栏任务，当前线程立刻往下走，不阻塞
void dispatch_barrier_async(dispatch_queue_t queue, dispatch_block_t block);
```

栅栏之前提交到这个队列的任务，全部执行完毕之后，才执行栅栏任务；栅栏任务执行完成之后，才会执行栅栏之后提交到这个队列的任务。

栅栏只对**同一个自定义并发队列**生效！全局队列 `dispatch_get_global_queue` 不能用栅栏

### 使用

```objc
dispatch_queue_t concurrentQueue = dispatch_queue_create("com.wy.barrier1", DISPATCH_QUEUE_CONCURRENT);
    
    NSLog(@"开始");
    dispatch_async(concurrentQueue, ^{
        NSLog(@"任务1-%@",[NSThread currentThread]);
    });
    
    /* 2. 栅栏函数 */
    dispatch_barrier_async(concurrentQueue, ^{
        NSLog(@"---------------------%@------------------------",[NSThread currentThread]);
    });
    NSLog(@"中止");
    
    dispatch_async(concurrentQueue, ^{
        NSLog(@"任务2-%@",[NSThread currentThread]);
    });
    
    NSLog(@"结束");

```

```
开始
中止
结束
任务1-<NSThread: 0x60000170a000>{number = 4, name = (null)}
---------------------<NSThread: 0x60000170a000>{number = 4, name = (null)}------------------------
任务2-<NSThread: 0x60000170a000>{number = 4, name = (null)}
```

如果将例子中的`dispatch_barrier_async`换成`dispatch_barrier_sync`。`dispatch_barrier_sync`不仅阻塞了线程的执行，也阻塞了队列的执行。

## 调度组`dispatch_group`

**调度组用来监听一批异步任务，等组内所有任务全部执行完毕之后，执行收尾回调。**

### 核心API

```objc
// 1. 创建调度组
dispatch_group_t dispatch_group_create(void);

// 2. 手动入组：任务加入组（计数+1）
void dispatch_group_enter(dispatch_group_t group);
// 3. 手动出组：任务完成离开组（计数-1）
void dispatch_group_leave(dispatch_group_t group);

// 4. 等待组完成：阻塞当前线程，直到组内所有任务完成 / 超时
long dispatch_group_wait(dispatch_group_t group, dispatch_time_t timeout);

// 5. 组异步回调：所有任务完成后，在指定队列执行回调
void dispatch_group_notify(dispatch_group_t group, dispatch_queue_t queue, dispatch_block_t block);

// 自动 enter+leave，把任务加入组
void dispatch_group_async(dispatch_group_t group, dispatch_queue_t queue, dispatch_block_t block);

```

### 使用

**`dispatch_group_async`使用**

```objc
    //创建调度组
    dispatch_group_t group = dispatch_group_create();
    dispatch_queue_t queue = dispatch_get_global_queue(0, 0);
    dispatch_queue_t queue1 = dispatch_queue_create("com.wy.group", DISPATCH_QUEUE_CONCURRENT);
    
    dispatch_group_async(group, queue, ^{
        NSLog(@"任务一");
    });
    
    dispatch_group_async(group, queue1, ^{
        sleep(2);
        NSLog(@"任务二");
    });
    
    dispatch_group_notify(group, dispatch_get_main_queue(), ^{
        NSLog(@"任务执行完成");
    });
    

```

**进出组方式**

```objc
    dispatch_queue_t queue = dispatch_get_global_queue(0, 0);
    dispatch_group_t group = dispatch_group_create();
    
    dispatch_group_enter(group);
    dispatch_async(queue, ^{
        sleep(2);
        NSLog(@"任务一");
        dispatch_group_leave(group);
    });
    
    dispatch_group_enter(group);
    dispatch_async(queue, ^{
        NSLog(@"任务二");
        dispatch_group_leave(group);
    });
    
    dispatch_group_notify(group, dispatch_get_main_queue(), ^{
        NSLog(@"所有任务完成,可以更新UI");
    });

```

**`dispatch_group_wait`使用**

`dispatch_group_wait(dispatch_group_t group, dispatch_time_t timeout)`需要传入两个参数，一个参数是调度组，另一个参数是指定等待的时间。

一旦调用`dispatch_group_wait`函数,该函数就处理调用的状态而不返回值,只有当函数的`currentThread`停止,或到达`wait函数指定的等待的时间`,或`Dispatch Group`中的操作全部执行完毕之前,执行该函数的线程停止.

- 当指定`timeout`为`DISPATCH_TIME_FOREVER`时就意味着永久等待
- 当指定`timeout`为`DISPATCH_TIME_NOW`时就意味不用任何等待即可判定属于`Dispatch Group`的处理是否全部执行结束
- 如果`dispatch_group_wait`函数返回值不为`0`,就意味着虽然经过了指定的时间,但`Dispatch Group`中的操作并未全部执行完毕
- 如果`dispatch_group_wait`函数返回值为`0`,就意味着D`ispatch Group`中的操作全部执行完毕

```objc
    dispatch_queue_t queue = dispatch_get_global_queue(0, 0);
    dispatch_group_t group = dispatch_group_create();
    
    dispatch_group_enter(group);
    
    dispatch_async(queue, ^{
        sleep(2);
        NSLog(@"任务一");
        dispatch_group_leave(group);
    });
    
//    long timeout = dispatch_group_wait(group, dispatch_time(DISPATCH_TIME_NOW,3 * NSEC_PER_SEC));
    long timeout = dispatch_group_wait(group, dispatch_time(DISPATCH_TIME_FOREVER, 0));
    if (timeout == 0) {
        NSLog(@"回来了");
    }else{
        NSLog(@"等待中 -- 转菊花");
    }
    
    dispatch_group_enter(group);
    dispatch_async(queue, ^{
        NSLog(@"任务二");
        dispatch_group_leave(group);
    });
    
    dispatch_group_notify(group, dispatch_get_main_queue(), ^{
        NSLog(@"所有任务完成,可以更新UI");
    });

```

## 延迟函数`dispatch_after`

`dispatch_after`方法并不是在指定时间之后才开始执行处理，而是在**指定时间之后将任务追加到主队列中**。这个时间并不是绝对准确的，但想要大致延迟执行任务，`dispatch_after` 方法是很有效的。

```objc
-(void)afterTask{
    NSLog(@"开始");
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(3.0*NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
        NSLog(@"执行---%@",[NSThread currentThread]);
    });
}

```

## 单次函数`dispatch_once`

`dispatch_once`方法可以保证一段代码在程序运行过程中只被调用一次，而且在多线程环境下可以保证线程安全。

```objc
+ (instancetype)shareInstance{
    static WYManager *instance = nil;
    static dispatch_once_t onceToken;
    dispatch_once(&onceToken, ^{
        instance = [WYManager alloc]init];
    });
    return instance;
}

```
