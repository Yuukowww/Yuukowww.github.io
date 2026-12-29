---
title: GDN -- Gated Delta Networks
date: 2026-12-28
updated: 2026-12-28
categories: [AI, LLM]
tags: [LLM algorithm, Linear Attention, GDN]
description: 线性注意力架构以及门控衰减优化
cover: picture/miku7.jpg
---

# GDN

## Linear Attention

Linear Attention 的目的是, 通过核函数 $\phi$
$$
\mathrm{Softmax}\left(\frac{QK^\mathsf{T}}{\sqrt{d_k}}\right) \cdot V \approx (\phi(Q)\phi(K)^\mathsf{T}) V = \phi(Q) (\phi(K)^\mathsf{T}V)
$$

经典注意力的计算首先进行 $QK^\mathsf{T}$ 的点乘，其时间复杂度为 $O(N^2)$，再和 V点乘， 总时间复杂度为 $O(N^2d)$。 核表征(假设映射维数为$m$)下，后面两个矩阵乘通过结合律乘法缩为 $O(Nmd)$

拆解后，Linear Attention 输出满足
$$
o_t^\mathsf{T} = \frac{\sum_{i=1}^t \phi(q_t)^\mathsf{T}\phi(k_i) v_i }{\sum_{i=1}^t \phi(q_t)^\mathsf{T}\phi(k_i)} = \frac{\phi(q_t)^\mathsf{T} \sum_{i=1}^t \phi(k_i) v_i^\mathsf{T}}{\phi(q_t)^\mathsf{T} \sum_{i=1}^t \phi(k_i)}
$$

## SSM 和 Mamba

将两个KV相关的状态提取
$$
\begin{dcases}
S_t = \sum_{i=1}^t \phi(k_i) v_i^\mathsf T\\
z_t = \sum_{i=1}^t \phi(k_i)
\end{dcases}
$$

这样的状态迁移满足
$$
\begin{bmatrix}
S_t\\
z_t
\end{bmatrix} = \begin{bmatrix}
S_{t-1}\\
z_{t-1}
\end{bmatrix} + \begin{bmatrix}
\phi(k_t)v_t^\mathsf{T}\\
\phi(k_t)
\end{bmatrix}
$$

记
$$
\begin{dcases}
\mathbf{S}_t = \begin{bmatrix}
S_t\\
z_t
\end{bmatrix} \\[1.5em]
y_t = \begin{bmatrix}
\phi(k_t)v_t^\mathsf{T}\\
\phi(k_t)
\end{bmatrix}
\end{dcases}
$$

原状态转移表示为
$$
\mathbf{S}_t = \mathbf{S}_{t-1} + y_t
$$

Mamba在此基础上添加了遗忘机制，基于衰减因子 $\alpha_t$
$$
\mathbf{S}_t =\alpha_t\mathbf{S}_{t-1} + y_t
$$

## Delta Rule

在一次状态转移中添加了平方损失下的在线更新

$$
\mathcal L= \frac{1}{2}\|v-S^\mathsf{T}k\|^2
$$

$$
\nabla_S \mathcal L = -k(v-S^\mathsf{T}k)^\mathsf T
$$

$$
S_t - S_{t-1} = -\beta \nabla_S \mathcal L =  \beta k_t(v-S_{t-1}^\mathsf{T}k_t)^\mathsf{T}
$$

考虑 Mamba 的衰减因子
$$
S_t = \alpha_t S_{t-1}  + \beta k_t (v_t-\alpha_t S_{t-1}^\mathsf{T}k_t)^\mathsf{T} = \alpha_t(I-\beta k_tk_t^\mathsf{T})S_{t-1} +\beta k_tv_t^\mathsf{T}
$$








