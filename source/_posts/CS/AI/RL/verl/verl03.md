---
title: verl 03 -- HybridFlow verl的系统架构
date: 2026-12-27
updated: 2026-12-27
categories: [MLSys, RL Infrastructure]
tags: [RL, RL Framework, verl]
description: HybridFlow以及其它强化学习系统的论文阅读与强化学习系统架构设计
cover: picture/chisa2.jpg
---

整个RL周期需要 推理、训练、Advantage共同决定下一步策略梯度的生成与更新，现有的推理后端如 vLLM、sglang, 训练后段如 Megatron-LM、pytorch FSDP因此，分布式后训练框架主要考虑的是不同的后端之间的分布式调度和性能优化的问题

![PPO 后训练流程，含 Rollout、优势估计与 Actor 和 Critic 的权重更新](/picture/verl/ppo-flow.svg)

# InstructGPT [@ouyang2022training]

![instructGPT](/picture/verl/instructGPT.png)

整个强化学习系统中涉及四个模型以及其中两个模型的在线训练
- Base -- 未RL的模型
- Actor -- 用于Rollout 和 Train的执行模型，参与在线训练
- Critic -- 计算 advantage 的 critic model， 参与在线训练
- Reference -- 静态的对照模型，用于获取 $\pi_{ref}$ 计算每一轮和原始模型的偏移基线，对于可直接建模的数据集任务(比如简单的GSM8K mathRL, 能直接评估结果打分)则不需要reference model

传统RLHF中， Human Ranking 提供的是对于不同评价的 preference, 那么对于n条模型生成的回答的评分，能生成$\binom{n}{2}$ 种两两偏序。Bradley-Terry 模型将质量分数建模为
$$
P(i \succeq j) = \frac{e^{r_i}}{e^{r_i}+e^{r_j}} = \frac{1}{1+e^{-\Delta_{i,j}}}
$$

这实际就是二元 Softmax的概率分布，将得分距离映射为二维概率单形，这样能归一化生成0~1的相对误差，作为reward model 的损失函数进行训练

PPO 中需要 Critic Network 用以计算 Advantage. {% post_link CS/LLM/CS336/assignment5/assignment5-01 GAE和Advantage的估计 %} 中计算了Advantage 通过return prob 和 critic value 渐进估计 advantage的值
$$
A_t \approx G_t - V_\phi
$$

Critic Network 是在线学习的，根据 $s_i$ 的rollout的 更新 critic network的损失 $\mathbb{E}\|A_t\|^2$ 损失

顺着这个思路，自然会提出两个问题
- Critic Network 的训练和 Actor同步时，它的训练也占用显存和计算资源，这个资源如何节省
- 异步RL场景下，Critic Network 的同步训练势必会影响 Rollout 和 Training的解耦，同时如果每一个 ckpt都存储用于对应步的训练，全量参数保存也会导致巨量的IO和存储开销。那么如何解耦 Critic Network 和 Actor的训练呢

# Ray

**为什么我们要多线程管理不同的模块任务**



# HybridFlow [@Sheng_2025]

![HybridFlow 的六步 PPO 流程，从 Actor 生成到 Actor 和 Critic 训练](/picture/verl/hybridflow-steps.svg)

HybridFlow 则关注更加具体的内容，如何设计一个controller 作为能统一管理通信，任务管理的控制平面。

![hybridflow](/picture/verl/hybridflow.png)

在复杂分布式后训练的任务中，Actor 和 Critic 由于尺寸的不同与并行方式的不同，分组管理不同的训练进程和推理进程的驻留设置。比如Actor为 TP=4,DP=2, Critic TP=2, DP=4, 以及是否训推分离.


## Hierarchical APIs

这是 Hybrid Flow在软件工程架构的结构优化


## 训推切换

![hyperflow-train-rollout-topo](/picture/verl/hybridflow-rt-topo.png)

Hyperflow 预设为二机八卡 TP=4, DP=2


hyperflow-v allgather 参数将单机全量参数全部合并再分发DP=2 sharding 到四卡进行下一步 rollout

hyperflow Micro-DP groups 将对应的 DP 组分组，在 Micro-DP组内 Allgather

双机的每一个分片在一步更新的梯度不一定完全相同，单步Gradient Synchronization 通过对应分片的梯度逐参数均值更新

但这会激发一个问题: 假设 m个机器 单机n卡， 那么在 TP>n 的情况下，势必会遇见单步需要跨机同步参数的情况，这时的通信瓶颈不是机内的PCIe/NVLink 而是机器间的 IB/ROCE 的低速网络互联

# AReaL [@fu2026areallargescaleasynchronousreinforcement]

![areal](/picture/verl/areal.png)

Areal 解决的正是在 {% post_link CS/AI/RL/KiRL/kirl03 KiRL多卡推理长尾 %} 的问题， 在 TP=1 的情况下，单轮 rollout 的长尾效应显著，整个 Batch 必须等待最长序列完成。
