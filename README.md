# NEON BREACH 霓虹突围

纯前端网页 3D FPS。守住反应堆大厅，清除一波波入侵的无人机。

- **在线游玩**：https://baixjian.github.io/neon-breach-fps/
- **源码**：https://github.com/baixjian/neon-breach-fps
- **首发**：2026-12-16 · v1.0.0

## 特点

- **零外部素材**：场景、武器、双手、敌人、光照、粒子特效全部由代码生成几何体与 Canvas 纹理；
  音效由 Web Audio 振荡器与滤波噪声实时合成。不使用任何外部 GLB 模型、贴图或音频文件。
  唯一网络依赖是 Three.js 库本身（CDN 固定版本 0.160.0）。
- **完整 FPS 手感**：指针锁定视角、WASD + 疾跑 + 跳跃、机瞄（右键）、全自动步枪 / 半自动手枪双武器、
  换弹动画、后坐力、枪口火光、曳光、抛壳、命中标记、弱点暴击、受击红闪与镜头震动。
- **敌人 AI**：三种敌人（巡逻无人机远程能量弹、毒刺突袭者高速近战、重装堡垒高血量压进），
  含横移走位、个体分离、视线判定、近战与远程攻击；波次递增，击杀掉落生命 / 护甲 / 弹药补给。
- **HUD**：生命 / 护甲条、弹药、波次与剩余敌人、得分、实时小地图、FPS 与种子显示、击杀播报。
- **确定性模拟核心**：游戏规则在 `src/sim.js`，零依赖、固定 60 tick/s、种子随机。
  相同种子 + 相同逐 tick 输入必然得到相同结果，可用回放哈希核验（见下）。

## 操作

| 按键 | 动作 |
|---|---|
| W A S D | 移动 |
| 鼠标 | 视角（点击开始后锁定，Esc 暂停） |
| 左键 / 右键 | 射击 / 机瞄 |
| Shift | 疾跑（疾跑中无法射击） |
| 空格 | 跳跃 |
| R | 换弹 |
| 1 / 2 | 切换步枪 / 手枪 |

弱点是敌人发光的眼睛，命中暴击 ×2.2。网址加 `?seed=任意数字` 可换一局随机种子。

## 本地运行

```bash
# 任选其一（ES module 需要 http 协议，不能直接双击 index.html）
python3 -m http.server 8000
# 或
npx serve .
```

然后打开 http://localhost:8000

## 核验（可复现）

```bash
node tools/verify.js        # 脚本机器人打 60 秒，回放哈希必须等于黄金哈希 386d779e
node --test test/sim.test.js  # 7 个自动测试：确定性、碰撞、射击/换弹、敌人压迫等
```

`tools/verify.js` 会打印波次、得分、击杀、命中率与哈希；哈希不一致说明模拟代码被改动过。
CI（GitHub Actions）会在每次推送时自动跑同一套测试与核验。

## 结构

```
index.html          页面、HUD、开始/暂停/结算界面
src/sim.js          确定性模拟核心（浏览器与 Node 共用同一文件）
src/main.js         Three.js 渲染、输入、武器/敌人模型、粒子与 HUD 同步
src/audio.js        Web Audio 全合成音效
test/sim.test.js    自动测试（node:test，零依赖）
tools/verify.js     回放核验脚本（黄金哈希）
```

## 技术栈

Three.js 0.160 · WebGL · Web Audio · 原生 JavaScript（无构建步骤）· Node.js 内置测试运行器

## 许可

MIT，见 [LICENSE](LICENSE)。
