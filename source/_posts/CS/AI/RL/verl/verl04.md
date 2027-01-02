---
title: verl 04 -- verl async trainer 的训练生命周期管理
date: 2026-12-10
updated: 2026-12-27
categories: [MLSys, RL Infrastructure]
tags: [RL, RL Framework, verl]
description: Async Trainer 的相关组件以及训练周期循环方式
cover: picture/sakiko1.jpg
---

# verl Async Trainer

Async Trainer 中将 Rollouter 和 Trainer异步解耦，维护一个 FIFO的 Trajectory Buffer, Rollouter作为生产者，Trainer作为消费者




## Async Rollouter
`FullAsyncRollouter` 管理Rollout的生命周期对象，创建实例时消费基本的 `config`, `tokenizer`, `device_name`, `processor`， 通过Ray 进行 remote create 单独的进程而不直接进行类的创建，使之成为一个有独立进程、能被 Trainer 远程调用的常驻对象。


`_compute_rollout_resource_utilization` -- 对并发的容量上限进行规划

`_feed_sample` Rollouter 基于`rollout.yaml`设置， 对于PPO， 单个Prompt获取一个trajectory作为一个rollout sample, 对于GRPO, 一组多条Prompt分别推理获得 trajectory 构建为 rollout sample. GRPO的组内构建需要长尾等待耗时最长的response。


`_Process_worker` Rollouter 异步提交生成任务



# 其他概念

- **watermark refill** 异步RL中 rollouter 和 trainer 是解耦运行的，维护一个buffer，rollouter向内填充已经获得的 trajectory，trainer消费其中的trajectory。 设置两个边界线，以避免缓冲区满OOM以及缓冲区太少导致trainer忙等待浪费资源



