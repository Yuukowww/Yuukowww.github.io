---
title: KiRL 开发日记04 -- 与 veRL/slime 的对比实验
date: 2027-01-02
updated: 2026-01-02
categories: [MLSys, RL Infrastructure]
tags: [RL, RL Framework, KiRL, 负载均衡]
description: 对比 verl/slime 的双卡A800 实验以及 Backbone 复用下的梯度优化问题
cover: picture/kasuga9.jpg
---

# PPO 实验

| 阶段 | KiRL | verl | slime* |
|---|---:|---:|---:|
| Rollout | 4321.9 | 4630.2 | 4257.3 |
| Actor 重算 Old Log Prob | **3.9** | 699.7 | 177.2 |
| Reference Forward | 229.3 | 553.4 | 224.7 |
| Old Value | 248.5 | 316.7 | 165.8 |
| Critic Update | 联合更新 | 1117.5 | 865.4 |
| Actor Update | 1112.3 | 1687.3 | 884.5 |
| Weight Sync | 612.8 | 917.6 | 820.0 |
| Actor/Critic 装卸 | — | — | 31768.4 |
| 其他 | 45.4 | 31.8 | 1298.5 |
| **Total** | **6574.3** | **9954.2** | **40461.8** |

表中为第 2–20 步的平均耗时，单位为 ms/步。slime* 使用 Megatron PPO，单独列出装卸开销。

## 共享 Backbone 的联合梯度优化

KiRL 的 Actor 和 Critic 共用一个 Transformer。对第 $t$ 个回答 token $a_t$，令 $s_t=(x,a_{<t})$ 表示 prompt 和已经生成的前缀。`_ActorCritic` 取同一个位置的最后一层隐状态 $h_t$，同时预测下一个 token 的分布和采取该动作前的状态价值。

$$
\begin{aligned}
h_t &= f_\theta(s_t),\\
z_t &= W_\pi h_t,\qquad \pi_t=\operatorname{softmax}(z_t),\\
V_t &= w_V^\top h_t+b_V.
\end{aligned}
$$

例如，最后一个 prompt token 的隐状态同时给出第一个回答 token 的分布和对应的基线 $V_1$。若隐藏维度为 $d$，Critic 只需额外引入 $d+1$ 个参数。

![KiRL PPO 共享骨干的双头计算图，策略梯度和加权价值梯度在隐状态处相加](/picture/KiRL/KiRL04/joint-gradient.svg)

### 两次前向的复用

- **估计旧策略和旧价值**。本次实验开启了 `recompute_old_log_probs`。在 `no_grad` 下，`ppo.old_values` 用 **248.5 ms** 同时算出旧 logits 和 $V_t^{\rm old}$。`ppo.old_log_prob` 从已有 logits 取出采样动作的对数概率，另用 **3.9 ms**。两项合计 **252.4 ms**，参考模型独立前向。
- **联合更新**。训练时重新执行一次带梯度的前向，两个头共享这次计算图。表中 **1112.3 ms** 包含两个头的前向、联合反向传播和优化器更新。

### 联合目标

用旧价值和经过 KL 惩罚的奖励计算 GAE，记原始优势为 $A_t$。先构造价值目标 $R_t=A_t+V_t^{\rm old}$，再对有效回答 token 的优势做全局标准化，得到策略使用的 $\hat A_t$。旧策略概率、旧价值、$\hat A_t$ 和 $R_t$ 在本轮更新中均视为常数。

记 $\langle\cdot\rangle$ 为单卡当前微批次内有效回答 token 的均值。本次实验的策略比率和裁剪后的价值预测为

$$
\begin{aligned}
\rho_t &= \frac{\pi_t(a_t)}{\pi_{\rm old}(a_t\mid s_t)},\\
\bar V_t &= V_t^{\rm old}+\operatorname{clip}(V_t-V_t^{\rm old},-0.2,0.2).
\end{aligned}
$$

将熵奖励并入 Actor 损失，记 $H(\pi_t)$ 为词表分布的熵。KiRL 最小化

$$
\begin{aligned}
L_\pi &= -\left\langle\min\big(\rho_t\hat A_t,\,
\operatorname{clip}(\rho_t,0.8,1.2)\hat A_t\big)\right\rangle,\\
L_A &= L_\pi-0.01\left\langle H(\pi_t)\right\rangle,\\
L_V &= \frac12\left\langle\max\big((V_t-R_t)^2,(\bar V_t-R_t)^2\big)\right\rangle,\\
L &= L_A+0.5\,L_V.
\end{aligned}
$$

### 双路梯度联合优化

沿两个线性头反传到 $h_t$，得到

$$
\frac{\partial L}{\partial h_t}
=\underbrace{W_\pi^\top\frac{\partial L_A}{\partial z_t}}_{\text{Actor}}
+\underbrace{0.5\,w_V\frac{\partial L_V}{\partial V_t}}_{\text{Critic}}.
$$

两路梯度在同一个隐状态处相加，再一起穿过共享的 Transformer。对骨干参数 $\theta$，裁剪前的梯度为

$$
\boxed{\nabla_\theta L=\nabla_\theta L_A+0.5\,\nabla_\theta L_V}.
$$

KiRL 对每个micro-step的联合损失调用一次 `backward`，梯度累积结束后对骨干和两个头一起做全局范数裁剪，再执行一次 `optimizer.step()`。

**第一步有个特例。** KiRL 将价值头的 $w_V$ 和 $b_V$ 初始化为零。首次反传时，即使价值预测有误差，传回 $h_t$ 的价值梯度也是零。但价值头自身的梯度

$$
\nabla_{w_V} L=0.5\sum_t h_t\,\frac{\partial L_V}{\partial V_t}
$$

仍可非零。等 $w_V$ 更新后，价值误差就能通过共享骨干影响下一轮的策略分布，即使发布给 vLLM 的权重里没有价值头。



联合梯度优化能在一定条件下满足 Actor / Critic 沿着同一方向优化，但是在长程RL中也可能出现梯度冲突

独立优化的模型是独立的优化
$$
\min_{\theta,\varphi}\begin{bmatrix}L_A(\theta)\\L_V(\phi)\end{bmatrix}
$$

Jacobian 矩阵为
$$
J = \begin{bmatrix}
\nabla_\theta L_A& 0\\
0& \nabla_\phi L_V
\end{bmatrix}
$$

即使构建联合损失
$$
L = L_A+kL_V
$$

也不会出现目标函数的梯度冲突

共享Backbone 的条件下，假设共享Backbone 的参数族为 $\theta$, 优化目为
$$
\min_{\theta,\phi,\psi}\begin{bmatrix}
L_A(\theta,\psi)\\
L_V(\theta,\phi)
\end{bmatrix}
$$

Jacobian 为
$$
J = \begin{bmatrix}
\nabla_\theta L_A & \nabla_\psi L_A & 0\\
\nabla_\theta L_V & 0 & \nabla_\phi L_V
\end{bmatrix}
$$

$$
g_A^Tg_V = [\nabla_\theta L_A,\nabla_\psi L_A, 0]^\mathsf{T}[\nabla_\theta L_V,0, \nabla_\phi L_V] = \nabla_\theta L_A^\mathsf{T} \nabla_\theta L_V
$$

记
$$
\begin{dcases}
g_A' = \nabla_\theta L_A\\
g_V' = \nabla_\theta L_V
\end{dcases}
$$

通过 Gram-Schimidt 正交化，对 Critic 基变换
$$
\tilde{g_V} = g_V' - \frac{g_V'^\mathsf{T} g_A'}{\|g_A'\|^2} g_A'
$$

这满足 $g_A'^\mathsf{T}\tilde{g}_V = 0$

联合更新变为
$$
\theta_{t+1}-\theta_t = -\eta (g_A' + k\tilde{g}_V)
$$
从而有
$$
L_A(\theta_{t+1})\approx L_A(\theta_t) - \eta g_A^\mathsf{T} (g_A'+k\tilde{g}_V) = L_A(\theta_t) - \eta \|g_A\|^2
$$
Actor 的一阶下降量在联合优化下的和独立的下降中是相同的，但是并没有保证Critic 的完全一致

