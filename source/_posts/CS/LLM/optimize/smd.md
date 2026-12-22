---
title: Spherical motion dynamic -- 球面动力学
date: 2026-05-17
updated: 2026-08-24
description: Weight Decay 约束下优化器训练的梯度模稳定性与线性收敛性，以及角度更新量的线性稳定性
categories: [AI, Deep Learning]
tags: [Optimization, Training Dynamics]
math: true
cover: picture/kasuga3.jpg
---
# Spherical motion dynamic
本文主要介绍了归一化神经网络在训练中，在 Weight Decay 的约束下，**权重范数（Weight Norm）和角度更新步长（Angular Update）** 会以线性速率收敛到由超参数决定的平衡态值。

## 基本假设

> **Hypothesis 1.** **稳定性假设**
>
> - 学习率远小于1 $\eta \ll 1$
> - 达到**稳定态**时(即权重范数收敛时)， 有 $\|w_{t}\|\simeq\|w_{t+1}\|$


> **Hypothesis 2.** **Scaling-Invarient**
>
> $$
> \forall k, \mathcal{L}(kw) = \mathcal{L}(w)
> $$
> 基于这个假设可以得到两个基本性质



**Property 1.** 权重方向与Loss的梯度向量的方向正交
$$
\left<w_t,\nabla_{w}\mathcal{L}(w_t) \right> = 0
$$
**Proof:**
由于Scaling-Invarient Property, $f(k) = \mathcal{L}(kw)$是关于$k$ 的常函数，则
$$
\frac{\mathrm{d} \mathcal{L}(kw)}{\mathrm{d} k } =\sum_{j}\frac{\partial \mathcal{L}(kw)}{\partial w_i}\frac{\mathrm{d}(kw_i)}{\mathrm{d}k} = \sum_i \frac{\partial \mathcal{L}(kw)}{\partial w_i} \cdot w_i = \left<w,\nabla_w\mathcal{L}(w)\right> = 0
$$
对于任何$w = w_t$均成立

**Corollary 1.** 没有Weight Decay的优化器的权重范数是严格增的

**Proof:**
$$
\begin{aligned}
\|w_{t+1}\|^2&=\|w_t-\eta \nabla_w\mathcal{L}(w)\|^2\\
&= \|w_t\|^2 +\|\eta\nabla_w\mathcal{L}(w)\|^2 -\eta\left<w_t,\nabla_w\mathcal{L}(w)\right> \\
&=\|w_t\|^2 +\|\eta\nabla_w\mathcal{L}(w)\|^2 \geq  0
\end{aligned}
$$
这说明如果没有Weight Decay, 优化器在有限步梯度下降中难以实现权重范数收敛



**Property 2.** Gradient Homogeneity
$$
\nabla_{kw}\mathcal{L}(kw) = \frac{1}{k} \nabla_w \mathcal{L}(w)
$$
**Proof:**
$$

\nabla_w \mathcal{L}(w) = \nabla_w\mathcal{L}(kw) = \left(\frac{\partial \mathcal{L}(kw)}{\partial w_i}\right)_{i\leq n} = k\left(\frac{\partial \mathcal{L}(kw)}{\partial (kw_i)}\right)_{i\leq n} =k\nabla_{kw}\mathcal{L}(kw)
$$
即
$$
\nabla_{kw}\mathcal{L}(kw) = \frac{1}{k} \nabla_w \mathcal{L}(w)
$$
或者记为
$$
\nabla \mathcal{L}(kw) = \frac{1}{k}\nabla\mathcal{L}(w)
 $$



## 分析对象

本文主要的分析对象是优化器的梯度与优化前后的向量夹角。做如下定义

**Definition 1.** SGD的归一化梯度与归一化学习率

这个的计算需要基于向量的模长已经收敛的假设，即 $\|w_{t+1}\| \simeq \|w_t\|$

对于最朴素的随机梯度下降，有
$$
w_{t+1} = w_t - \eta \nabla_w\mathcal{L}(w_t):=w_t - \eta\cdot  g_t
$$

取归一化向量梯度下降$\tilde{w_t} = \dfrac{w_t}{\|w_t\|}$, 根据**Property2**与模长收敛 , 有
$$
\tilde{w}_{t+1} = \tilde{w}_{t} - \frac{\eta}{\|w_t\|} \nabla_w \mathcal{L}(w_t) = \tilde{w}_t - \frac{\eta}{\|w_t\|^2} \nabla\mathcal{L}(\tilde{w}_t):= \tilde{w}_t -\frac{\eta}{\|w_t\|^2}\cdot \tilde{g}_t
$$
记
$\eta_{err} = \dfrac{\eta}{\|w_t\|^2}$ 为修正后的学习率

**Definition 2。** 夹角更新量
$$
\Delta_t = \arccos \left(\frac{\left< w_t,w_{t+1}\right>}{\|w_t\|\|w_{t+1}\|}\right)
$$
对于充分小的学习率$\eta$且 $\|w_t\|\simeq \|w_{t+1}\|$时，有
$$
\Delta_t = \frac{\|\eta\cdot g_t\|}{\|w_t\|} = \frac{\eta}{\|w_t\|}\nabla\mathcal{L}(w_t)
$$


## Core Concept
### SGD 的 稳定性讨论
**Theorem 1.** SGD 的梯度模稳定态

考虑带WD的SGD
$$
w_{t+1} = w_{t} - \eta(g_t+\lambda w_t)
$$
取模得
$$
\begin{aligned}
\|w_{t+1}\|^2 &= \|w_t\|^2 +\eta^2 \|g_t+\lambda w_t\|^2 - 2\eta w_t(g_t+\lambda w_t)\\
& = \|w_t\|^2 +\eta^2\|g_t\|^2 + \eta^2\lambda^2 \|w_t\|^2 -2\eta\lambda \|w_t\|^2\\
& = \left(1-\eta\lambda \right)^2\|w_t\|^2 +\frac{\eta^2\|\tilde{g}_t\|^2}{\|w_t\|^2}
\end{aligned}
$$

取$x_t = \|w_t\|^2$, 此时需要一个 $\|\tilde{g}_t\|^2$ 的下界保证 $\|\tilde{g}_t\|^2> l$, 以保证分子为$t$无关的常数，则
$$
x_{t+1} \geq (1-2\eta\lambda)x_t + \frac{\eta^2 l}{x_t}
$$
对于递推
$$
x_{t+1} \geq Ax_t + \frac{B}{x_t}\quad A>0,B>0
$$
正不动点为
$$
x^* = Ax^* + \frac{B}{x^*}
$$
即
$$
x^* = \sqrt{\frac{B}{1-A}}
$$
对于充分大的$t$， 有
- $\forall t,x_t< x^*$
则
$$
\begin{aligned}
x^* -x_{n+1}&\leq x^* -Ax_n -\frac{B}{x_n}\\
& = x^* -Ax_n - \frac{(1-A)x^{*2}}{x_n}\\
& = x^* -x_n +(1-A)x_n -\frac{(1-A)x^{*2}}{x_n}\\
& = (x^*-x_n)  \left(1-\frac{(1-A)(x_n+x^*)}{x_n}\right)\\
& = (x^*-x_n) \left(A -\frac{(1-A)x^*}{x_n} \right)\leq A(x^*-x_n)
\end{aligned}
$$
因此
$$
x_t \geq x^* - A^{t-1}|x^*-x_1|
$$
- $\exists t, x_t> x^*$

$$
x_t>x^*> x^* - A^{t-1}|x^*-x_1|
$$

因此SGD 的不动点为
$$
x^* = \sqrt{\frac{\eta l }{2\lambda}}
$$
即
$$
\|w_t\| = \sqrt[4]{\frac{\eta l }{2\lambda}}
$$
且对于某个充分大的$t_0, \,t>t_0$时有
$$
x_t > \sqrt{\frac{\eta l}{2\lambda}} - (1-2\eta\lambda)^{t-1}\left|\sqrt{\frac{\eta l}{2\lambda}} - x_1\right|
$$
考虑递推
$$
x_{t+1} = (1-2\eta\lambda)x_t+\frac{L_t\eta^2}{x_t}
$$
真实不动点为
$$
\mathbb{E}[x_{t+1}\big| x_t] = (1-2\eta\lambda)\mathbb{E}[x_t]+\mathbb{E}\left[\frac{L_t\eta^2}{x_t}\right]
$$
这导出了稳定性的第二个要求：$\mathbb{E}[L_t\big| x_t] = L$，$\|\tilde{g}_t\|^2$的期望稳定。基于这个要求，我们得出
$$
x^* = (1-2\eta\lambda )x^* +\frac{L\eta^2}{x^*}
$$
$$
x^* = \sqrt{\frac{\eta L}{2\lambda}}
$$
基于最佳平方估计的理念，我们试图去证明权重范数的二阶矩是线性收敛的

$$
\begin{aligned}
\mathbb{E}\left[(x_{t+1}-x^*)^2\big| x_t\right] &= \mathbb{E}\left[ [1-2\eta\lambda -\frac{L\eta^2}{x_tx^*})(x^*-x_t)+\eta^2\frac{L_t-L}{x_t}]^2\big | x_t\right]\\
&= \left(1-2\eta\lambda-\frac{L\eta^2}{x_tx^*}\right)^2(x^*-x_t)^2 +\eta^2\left(1-2\eta\lambda-\frac{L\eta^2}{x_tx^*}\right)(x^*-x_t)\mathbb{E}\left[\frac{L_t-L}{x_t}\big|x_t\right] + \mathbb{E}\left[\left(\eta^2\frac{L_t-L}{x_t}\right)^2\Big| x_t\right]\\
&= \left(1-2\eta\lambda-\frac{L\eta^2}{x_tx^*}\right)^2(x^*-x_t)^2 + \frac{\eta^4}{x_t^2} \mathbb{E}[(L_t-L)^2\big| x_t]
\end{aligned}
$$

此时我们需要梯度模的二阶中心矩稳定，即满足 $\mathbb{E}[(L_t-L)^2\big| x_t] = V$， 这就是稳定性的第三个条件

基于这三个条件，我们总有
$$
\begin{aligned}
\mathbb{E}\left[(x_{t+1}-x^*)^2\big| x_t\right]&\leq (1-2\eta\lambda)^2 (x^*-x_t)^2+\frac{4\lambda V\eta^3}{l}
\end{aligned}
$$
对于整体权重范数的二阶中心矩，且根据全期望公式，有
$$
\begin{aligned}
\mathrm{E}[(x_{t+1}-x^*)^2] & = \mathbb{E}[\mathbb{E}[(x_{t+1}-x^*)^2\big | x_t]]\\
&\leq (1-2\eta\lambda)^2 \mathbb{E}[(x^*-x_t)^2]+\frac{4\lambda V\eta^3}{l}
\end{aligned}
$$
对于$t< t_0$ 的期望总是一个有限值，因此总有有限的常数$N, K$
$$
\mathrm{E}[(x_{t}-x^*)^2] < (1-2\eta\lambda )^{2t}N +K
$$
这便说明了WD-SGD 总会在某一充分大时刻后，以线性速度收敛到稳定态。WD-SGD 能达到稳定的条件为
$$
\begin{dcases}
\begin{aligned}
&\text{(梯度模下界存在)}
&\quad \exists\, l>0
&\quad L_t>l \\[2mm]
&\text{(梯度的期望与方差稳定)}
&\quad \exists\, L,V>0
&\quad \mathbb{E}[L_t\mid x_t]=L,\
      \mathbb{E}[(L_t-L)^2\mid x_t]=V
\end{aligned}
\end{dcases}
$$

**Theorem 2.** SGD的角度更新速度

当归一化梯度模 $\|\tilde{g}_t\|_2$ 趋于稳定时，角度更新量会以线性速率稳定到固定的角度更新量，即
$$
|\Delta_t-\sqrt{2\lambda\eta}|\leq C(1-\eta\lambda)^t
$$
对于
$$
w_{t+1} = w_{t} - \eta(g_t+\lambda w_t)
$$
有
$$
\left<w_{t+1},w_t\right> = \|w_t\|^2 - \eta\lambda \|w_t\|^2 = (1-\eta\lambda )\|w_t\|^2
$$
$$
\begin{aligned}
\cos^2 \Delta_t &= \frac{\left<w_{t+1},w_t\right>^2}{\|w_t\|^2\|w_{t+1}\|^2}\\
&= \frac{(1-\eta\lambda)^2 \|w_t\|^4}{\|w_t\|^2\|w_{t+1}\|^2}\\
&= (1-\eta\lambda)^2\frac{\|w_t\|^2}{\|w_{t+1}\|^2}\\
&\sim(1-2\eta\lambda)\frac{\|w_t\|^2}{\|w_{t+1}\|^2}
\end{aligned}
$$
根据梯度模稳定性
$$
\left|\cos^2\Delta_t - 1+2\eta\lambda\right| = (1-2\eta\lambda)\left|\frac{\|w_t\|^2}{\|w_{t+1}\|^2} - 1\right|= \mathcal{O}(1-4\eta\lambda)^t
$$
$$
\begin{aligned}
|\cos \Delta_t - 1+2\eta\lambda| &\sim \left|2\sin^2\frac{\Delta_t}{2} - 2\eta\lambda\right| \\
&= \frac{1}{2}|\Delta_t^2-4\eta\lambda| \\
&\sim |\Delta_t - 2\sqrt{\eta\lambda}|
\end{aligned}
$$

因此
$$
|\Delta_t-2\sqrt{\eta\lambda}| = \mathcal{O}(1-4\eta\lambda)^t
$$

## pbSGD

[苏剑林的博客中](https://spaces.ac.cn/archives/11196) 提到了梯度优化基于某种度量诱导的优化方向诱导的Optimizer。优化问题总关注于什么度量能让一阶下降在单位向量上有最好的下降。

$$
\mathcal{L}(w+\Delta w) -\mathcal{L}(w) = \left<\nabla_w\mathcal{L}(w),\Delta w\right>=:\left<g,\Delta w\right>
$$
负归一化 $\Delta w = -k\varphi$, 其中 $k\in [0,\eta], \eta = \max\rho(\Delta w)$
$$
\mathcal{L}(w+\Delta w) -\mathcal{L}(w) = -k\left<g,\varphi\right>
$$
因此优化问题化为单变量的maximum优化
$$
\max_{\varphi}\left<g,\varphi\right>\quad\mathrm{s.t.}\quad \rho(\varphi) = 1
$$

{% post_link math/Optimation/convex_set Fenchel共轭 %}给出了当选定 $p$-norm 作为度量时，
$$
\psi(v) = \frac{1}{p}\|v\|_p^p
$$


$$
\nabla \psi^\ast(g) = \argmax_v\left\{\left<g,v\right> - \frac{1}{p}\|v\|_p^p\right\}
$$

pbSGD定义
$$
\sigma_\gamma(g) = \psi^\ast(g) = \frac{1}{q}\|g\|_q^q
$$
其中 $\gamma = q-1$
$$
x_{t+1}=x_t-\alpha_t\sigma_\gamma(g_t)
$$
求导得
$$
\nabla\sigma_\gamma(g_t) = \left(\mathrm{sign}(g_i)\gamma|g_t|_i^{\gamma-1}\right)_i
$$
最优下降方向为
$$
d^\ast = -\frac{\mathrm{sign}(g)|g|^{q-1}}{\|\mathrm{sign}(g)|g|^{q-1}\|_p} = \frac{\mathrm{sign}(g)\|g\|^{q-1}}{\|g\|_p^{q-1}}
$$
$$
\|d^\ast\|_p = 1
$$
