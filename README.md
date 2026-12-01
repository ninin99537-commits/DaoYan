# 剧情导演 · 剧情编排系统

一个酒馆助手（Tavern Helper）脚本。
同族第三块拼图：**彼方管"人"、烟火管"世界"，剧情导演管"戏"** ——
它不为主 AI 新增设定、不记录世界事实，只做剧情的编排：伏笔、冲突、节奏、挫折与收束。

它针对主 AI 的三个结构性缺陷各给一个机制：

```
视野缺陷  只看得见最近几层楼 → 剧情账本（外置的长线记忆）
迎合缺陷  "舔玩家"，除非明令否则绝不写失败 → 导演指令（外部剧本的既定安排）
结构缺陷  平铺直叙，没有"压制→爆发→喘息"的波形 → 导演引擎（代码层结构规则）
```

---

## 构建

```bash
pnpm install
pnpm build          # 产出 dist/剧情导演/index.js
```

`pnpm build:dev` 带 sourcemap；`pnpm watch` 是开发监听。

> 仓库里**不含**测试、设计文档、其它插件。那些在开发用的完整仓库里。

## 装进酒馆（推荐：引子，可自动更新）

**不要**把整个 bundle 粘进脚本库。贴下面这一段**引子**
（酒馆助手 → 新建脚本 → 整段粘进去 → 启用）：

```js
// ============================================================
// 剧情导演 · 加载引子（v5）
// 取值顺序：本地 → version.json（raw / jsDelivr 多源，取构建时间最新）→ GitHub API → 上次的 sha → @master
// ⚠ 不给 import 加 ?t=：换 URL 会在同一页面挂出第二个悬浮球
// ============================================================
(async () => {
  const 本地 = 'http://localhost:5500/dist/剧情导演/index.js';
  const 仓库 = 'ninin99537-commits/DaoYan';
  const 文件 = 'dist/剧情导演/index.js';
  const 版本 = 'dist/剧情导演/version.json';
  const 键 = `sha:${仓库}`;
  const 记 = m => console.info(`[导演] ${m}`);

  try {
    await import(本地);
    记('已从本地加载 ' + 本地);
    return;
  } catch {}

  // ① 并行读版本指针。raw 只有 5 分钟缓存，jsDelivr 的分支缓存可能十几小时且有多个边缘，
  //    所以按 version.json 里的「构建时间」挑最新的一份，谁旧都不影响结果。
  const 源 = [
    `https://raw.githubusercontent.com/${仓库}/master/${版本}`,
    `https://cdn.jsdelivr.net/gh/${仓库}@master/${版本}`,
    `https://testingcf.jsdelivr.net/gh/${仓库}@master/${版本}`,
  ];
  const 指针们 = await Promise.all(
    源.map(async 地址 => {
      try {
        const 响应 = await fetch(地址, { cache: 'no-store' });
        if (!响应.ok) return null;
        const j = await 响应.json();
        return j && j.sha ? j : null;
      } catch {
        return null;
      }
    }),
  );
  const 有效 = 指针们.filter(Boolean).sort((a, b) => String(b.构建时间).localeCompare(String(a.构建时间)));
  let 引用 = 有效[0]?.sha ?? '';
  let 来源 = 有效.length ? `version.json×${有效.length}` : '';

  // ② 退 GitHub API（60 次/小时/IP，拿不到就不再死试）
  if (!引用) {
    for (let 次 = 1; 次 <= 2 && !引用; 次++) {
      try {
        const 响应 = await fetch(`https://api.github.com/repos/${仓库}/commits/master`, { cache: 'no-store' });
        if (!响应.ok) break;
        const 提交 = await 响应.json();
        if (提交 && 提交.sha) {
          引用 = 提交.sha;
          来源 = 'api';
        }
      } catch {
        break;
      }
      if (!引用) await new Promise(等 => setTimeout(等, 800));
    }
  }

  // ③ 再退：上次成功过的 sha（比 @master 可靠得多）
  if (!引用) {
    try {
      const 上次 = localStorage.getItem(键);
      if (上次) {
        引用 = 上次;
        来源 = '上次';
      }
    } catch {}
  }

  // ④ 什么都不知道才兜底 @master
  let 地址表;
  if (引用) {
    地址表 = [`https://testingcf.jsdelivr.net/gh/${仓库}@${引用}/${文件}`, `https://cdn.jsdelivr.net/gh/${仓库}@${引用}/${文件}`];
  } else {
    console.warn('[导演] 取不到 sha —— 直接兜底 @master，内容可能不是最新');
    地址表 = [`https://cdn.jsdelivr.net/gh/${仓库}@master/${文件}`, `https://testingcf.jsdelivr.net/gh/${仓库}@master/${文件}`];
  }

  let 用了 = '';
  for (let 轮 = 1; 轮 <= 4 && !用了; 轮++) {
    for (const 地址 of 地址表) {
      try {
        await import(地址);
        用了 = 地址;
        break;
      } catch {}
    }
    if (!用了) await new Promise(等 => setTimeout(等, 1500));
  }
  if (!用了) throw new Error('本地和线上都取不到构建');
  if (引用 && !用了.includes('@master')) {
    try {
      localStorage.setItem(键, 引用);
    } catch {}
  }
  记(`引子已加载: ${用了.includes('@master') ? 'master(兜底)' : 引用.slice(0, 7)} [${来源 || '?'}] ← ${用了}`);
})().catch(错误 => console.error('[导演] 引子加载失败:', 错误));
```

**每次发版只需 `git push`，刷新页面就会拿到新版本** —— 引子先读仓库里的
`dist/剧情导演/version.json`（普通文件 GET，不消耗 GitHub API 的 60 次/小时额度），
再用 `@<sha>` 引 jsDelivr。sha 是永久缓存且不可变，所以不会拿到"半新半旧"的产物。

> **⚠ 本仓库必须是 public。** jsDelivr 只服务公开仓库；仓库私有 ⇒ jsDelivr 404。

## 装进酒馆（备选：手动粘贴）

`pnpm build` 之后，把 `dist/剧情导演/index.js` 的内容贴进
**酒馆助手 → 脚本库 → 新建脚本**。这条路不会自动更新，每次发版都得重新粘贴。

## 目录

```
src/剧情导演/                    本脚本的全部源码
  README.md                     **详细文档在这里**（三个机制、字段、账本、引擎规则）
  index.ts                      入口
  运行状态.ts / 快照相关         状态与回退
  读书.ts / 世界书落点.ts        读世界书与写自己的条目
  悬浮球界面.vue / 页面-*.vue     界面
src/共用/                       与本脚本无关的共享层（楼层快照内核、世界书求值等）
@types/                         酒馆助手与酒馆接口的类型声明（构建需要）
```

## 与其它脚本的关系

- **不依赖**彼方或烟火。三者都写各自的常驻世界书条目。
- 读世界书时会**排除自己写的常驻条目**（`extra.daoyan` 标记）——
  那是"上一轮的推演结论"，不是世界设定。
- 目前**不排除**彼方/烟火写的条目（暂不与它们联动）。

## 许可

见 `LICENSE`。
