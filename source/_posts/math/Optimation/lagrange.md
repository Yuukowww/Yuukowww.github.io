---
title: 拉格朗日乘数法和松弛化
date: 2026-12-10
updated: 2026-12-10
categories: [Math, Optimization]
tags: [convex geometry, Optimization, KKT]
description: 从Hessian极值判定到KKT条件
cover: picture/kasuga8.png
---

# Hessian判别法

对于一个函数 $f:\mathbb{R}^m\to \mathbb{R}^n$, 其驻点为
$$
\nabla f(x^\ast) = 0
$$
满足
- $\nabla^2 f(x^\ast)\succ 0$ Hessian正定，局部的严格极小值
- $\nabla^2 f(x^\ast)\prec 0$ Hessian负定，局部的严格极大值
- 不定时，函数处于鞍点

$f(x,y) = x^2+y^2$
$$
\begin{dcases}
\frac{\partial f}{\partial x} = 2x\\[1em]
\frac{\partial f}{\partial y} = 2y\\
\end{dcases}
$$

$\nabla f(x^\ast) = 0\Longrightarrow x^\ast = (0,0)$

$$
\begin{pmatrix}
\dfrac{\partial^2f}{\partial x^2}&\dfrac{\partial^2f}{\partial x\partial y}\\
\dfrac{\partial^2f}{\partial y\partial x} &\dfrac{\partial^2 f}{\partial y^2}
\end{pmatrix} =\begin{pmatrix}2&0\\0&2\end{pmatrix}\succ 0
$$

$f(x,y) = x^2-y^2$
$$
\begin{dcases}
\frac{\partial f}{\partial x} = 2x\\[1em]
\frac{\partial f}{\partial y} = -2y\\
\end{dcases}
$$
$\nabla f(x^\ast) = 0\Longrightarrow x^\ast = (0,0)$

$$
\begin{pmatrix}
\dfrac{\partial^2f}{\partial x^2}&\dfrac{\partial^2f}{\partial x\partial y}\\
\dfrac{\partial^2f}{\partial y\partial x} &\dfrac{\partial^2 f}{\partial y^2}
\end{pmatrix} =\begin{pmatrix}2&0\\0&-2\end{pmatrix}
$$


![hessian](/picture/lagrange/hessian_optimal.png)


## 正则水平集定理

对于光滑映射
$$
F:\mathcal{M}^n\to \mathcal{N}^m
$$
在一点 $p\in \mathcal{M}$ 上
$$
\mathrm{d}F_p:T_p\mathcal{M}\to T_{F(p)}\mathcal{N}
$$

当
$$
\mathrm{rank}(\mathrm{d}F_p) = m
$$
时 ，$p$ 为 $F$ 的正则点


# Lagrange 乘数法

Hessian约束是无边界的约束
