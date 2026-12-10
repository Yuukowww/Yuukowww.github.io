---
title: verl 03 -- verl async trainer 的训练生命周期管理
date: 2026-12-10
updated: 2026-12-10
categories: RL
tag: [RL,RL framework,verl]
description: Async Trainer 的相关组件以及训练周期循环方式
cover: picture/sakiko1.jpg
---

# verl Async Trainer




## Async Rollouter
`FullAsyncRollouter` 管理Rollout的生命周期对象，创建实例时消费基本的 `config`, `tokenizer`, `device_name`, `processor`， 通过Ray 进行 remote create 单独的进程而不直接进行类的创建，使之成为一个有独立进程、能被 Trainer 远程调用的常驻对象。





`_compute_rollout_resource_utilization` -- 对并发的容量上限进行规划




# 其他概念

- **watermark refill** 异步RL中 rollouter 和 trainer 是解耦运行的，维护一个buffer，rollouter向内填充已经获得的 trait，trainer消费其中的trait。 设置两个边界线，以避免缓冲区满OOM以及缓冲区太少导致trainer忙等待浪费资源



