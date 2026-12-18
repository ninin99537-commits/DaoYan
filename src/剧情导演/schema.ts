import { z } from 'zod';
import { 提示档列表, 提示档默认, 迁移旧提示档 } from './toast';
import type { 书纲 } from './书纲';
import _ from 'lodash';

const 安全数 = (默认: number) => z.preprocess(v => (v === '' || v === null || v === undefined ? 默认 : Number.isFinite(Number(v)) ? Number(v) : 默认), z.number()).default(默认);
const 限幅数 = (默认: number, 最小: number, 最大: number) => 安全数(默认).transform(v => _.clamp(v, 最小, 最大));
const 限幅整数 = (默认: number, 最小: number, 最大: number) => 安全数(默认).transform(v => Math.max(最小, Math.min(最大, Math.round(v))));
const 布尔 = (默认: boolean) => z.boolean().default(默认);
const 串列 = (默认: string[] = []) => z.array(z.string()).default(默认);
const 接口基础字段 = { 地址: z.string().default(''), 密钥: z.string().default(''), 模型: z.string().default(''), 模型列表: 串列() };

export const ApiConfigSchema = z.object({ ...接口基础字段, 流式: 布尔(false), 直连: 布尔(true), 温度: 限幅数(0.8, 0, 2), 对账温度: 限幅数(0.2, 0, 2), 最大token: 限幅整数(60000, 1, 131072) }).prefault({});
export type ApiConfig = z.infer<typeof ApiConfigSchema>;

export const 接管轮数默认 = 4;
export const 连续高阈值默认 = 3;
export const 连续低阈值默认 = 3;
export const 偏离度列表 = ['关闭', '严格贴合', '允许偏离', '自由演绎'] as const;
export type 偏离度 = (typeof 偏离度列表)[number];
export const 记忆来源列表 = ['自动', 'ACU', '内置记忆', '关闭'] as const;
export type 记忆来源 = (typeof 记忆来源列表)[number];

export const MemoryApiConfigSchema = z.object({
  独立配置: 布尔(false), ...接口基础字段, 流式: 布尔(false), 直连跟随主接口: 布尔(true), 直连: 布尔(true), 温度: 限幅数(0.2, 0, 2),
  最大token: 安全数(0).transform(v => (v <= 0 ? 0 : Math.max(512, Math.min(131072, Math.round(v))))),
}).prefault({});
export type MemoryApiConfig = z.infer<typeof MemoryApiConfigSchema>;

export const EmbeddingApiConfigSchema = z.object({ 启用: 布尔(false), ...接口基础字段, 超时毫秒: 限幅整数(15000, 2000, 60000) }).prefault({});
export type EmbeddingApiConfig = z.infer<typeof EmbeddingApiConfigSchema>;

export const DecisionApiConfigSchema = z.object({
  启用: 布尔(false),
  地址: z.string().default('https://generativelanguage.googleapis.com/v1beta/decisions'),
  密钥: z.string().default(''),
  模型: z.string().default('gemini-decision-2'),
  超时秒数: 限幅整数(15, 3, 60),
  事前校准门控: 布尔(true),
  记忆精排: 布尔(true),
  记忆最低分: 限幅数(2.0, 0.5, 3.0),
  前置决策: 布尔(true),
  后置质检: 布尔(true),
  质检处置: z.enum(['仅告警', '自动拦截']).default('仅告警').catch('仅告警'),
  拦截阈值: 限幅数(0.78, 0.5, 0.98),
}).prefault({});
export type DecisionApiConfig = z.infer<typeof DecisionApiConfigSchema>;

export const 类型列表 = ['不限', '密室困局', '远行寻物', '许愿的代价', '无妄之灾', '人生转折', '冤家搭档', '查案追凶', '装傻反杀', '规矩压人', '能力惹祸'] as const;
export type 故事类型 = (typeof 类型列表)[number];
export const 故事类型旧名: Record<string, 故事类型> = {
  怪物屋: '密室困局', 金羊毛: '远行寻物', 愿望成真: '许愿的代价', 小人物大麻烦: '无妄之灾', 成人礼: '人生转折',
  冤家伙伴: '冤家搭档', 谁干的: '查案追凶', 傻人有傻福: '装傻反杀', 体制之内: '规矩压人', 超级英雄: '能力惹祸',
};

export const SettingsSchema = z.object({
  启用导演: 布尔(true), 真实命运模式: z.boolean().optional(),
  接口: ApiConfigSchema, 接口预设: z.record(z.string(), ApiConfigSchema).default({}), 记忆接口: MemoryApiConfigSchema, 向量接口: EmbeddingApiConfigSchema, 决策: DecisionApiConfigSchema,
  导演: z.object({
    自动接管: 布尔(true), 平静模式: 布尔(false), 事前校准: 布尔(false), 事前校准超时毫秒: 限幅整数(8000, 2000, 20000),
    提示条: z.preprocess(迁移旧提示档, z.enum(提示档列表).default(提示档默认)),
    更新频率: 安全数(1).transform(v => Math.max(1, Math.round(v))),
    快照保留份数: 限幅整数(30, 1, 100), 强度档位: 限幅整数(3, 1, 4),
    类型: z.enum(类型列表).default('不限').catch('不限'), 偏离度: z.enum(偏离度列表).default('关闭'),
    接管轮数: 限幅整数(接管轮数默认, 1, 20), 连续高阈值: 限幅整数(连续高阈值默认, 1, 10), 连续低阈值: 限幅整数(连续低阈值默认, 1, 10),
    结构规则优先: 布尔(true), 红线: 串列(), 防剧透: z.boolean().optional(), 防剧透伏笔: z.boolean().optional(), 防剧透章回: z.boolean().optional(),
    读取最近回复数: 限幅整数(3, 1, 20), 读取世界书: 布尔(true), 读取全局世界书: 布尔(false), 世界书排除: 串列(),
    记忆来源: z.enum(记忆来源列表).default('自动').catch('自动'), 记忆压缩批大小: 限幅整数(2, 1, 6),
    注入世界书条目: 布尔(true), 保护角色: 串列(), 预填充: 布尔(false),
  }).prefault({}).transform(({ 防剧透, ...d }) => ({ ...d, 防剧透伏笔: d.防剧透伏笔 ?? 防剧透 ?? true, 防剧透章回: d.防剧透章回 ?? 防剧透 ?? true })),
  标签: z.object({ 模式: z.enum(['排除', '只读']).default('排除').catch('排除'), 列表: 串列(['aftertalk']) }).prefault({}),
}).prefault({});
export type Settings = z.infer<typeof SettingsSchema>;

export type 节拍 = '受挫' | '小胜' | '阴影' | '反转' | '兑现伏笔' | '高潮' | '余波' | '日常';
export type 伏笔状态 = '埋下' | '潜伏' | '发酵' | '待兑现' | '已引爆' | '已消亡';
export type 冲突阶段 = '铺垫' | '升级' | '僵持' | '决战' | '收束' | '已收档';
export type 章回进度 = '铺垫' | '推进' | '收束' | '已完结';
export type 死亡抉择 = '视角转移' | '世界观内复活' | '剧终结算' | '';
export const 未结束伏笔状态: 伏笔状态[] = ['埋下', '潜伏', '发酵', '待兑现'];
export const 终态伏笔状态: 伏笔状态[] = ['已引爆', '已消亡'];
export const 伏笔跨度列表 = ['短', '中', '长'] as const;
export type 伏笔跨度 = (typeof 伏笔跨度列表)[number];
export const 反转类型列表 = ['身份揭露', '盟友背叛', '假胜利', '迟到的代价', '旧承诺反噬', '误读预言', '动机反转', '规则反转'] as const;
export type 反转类型 = (typeof 反转类型列表)[number];
export const 裂缝阶段列表 = ['潜伏', '动摇', '逼近临界', '已倒戈', '已化解'] as const;
export type 裂缝阶段 = (typeof 裂缝阶段列表)[number];
export const 两难状态列表 = ['酝酿', '摊牌', '已抉择', '已消解'] as const;
export type 两难状态 = (typeof 两难状态列表)[number];
export const 倒计时可见性列表 = ['明钟', '暗钟'] as const;
export type 倒计时可见性 = (typeof 倒计时可见性列表)[number];
export const 倒计时状态列表 = ['进行中', '已化解', '已引爆'] as const;
export type 倒计时状态 = (typeof 倒计时状态列表)[number];
export const 错位状态列表 = ['成立', '动摇', '已揭穿'] as const;
export type 错位状态 = (typeof 错位状态列表)[number];
export const 因果债状态列表 = ['潜伏', '反噬中', '已偿还', '已消解'] as const;
export type 因果债状态 = (typeof 因果债状态列表)[number];
export const 暴露阶段列表 = ['无察觉', '起疑', '暗中试探', '掌握实锤', '已曝光'] as const;
export type 暴露阶段 = (typeof 暴露阶段列表)[number];
export const 交易性质列表 = ['利益交换', '饮鸩止渴'] as const;
export type 交易性质 = (typeof 交易性质列表)[number];
export const 诱惑状态列表 = ['摆出', '已饮鸩', '代价发作', '已赎清', '已拒绝', '履约中', '已两清'] as const;
export type 诱惑状态 = (typeof 诱惑状态列表)[number];
export const 局势退路类别列表 = ['退路与庇护', '多方牵制'] as const;
export type 局势退路类别 = (typeof 局势退路类别列表)[number];
export const 局势退路状态列表 = ['稳固', '动摇', '已断绝', '渔翁入局'] as const;
export type 局势退路状态 = (typeof 局势退路状态列表)[number];
export const 势位状态列表 = ['生效', '动摇', '失效'] as const;
export type 势位状态 = (typeof 势位状态列表)[number];
export const 必演时机列表 = ['已为真', '将发生'] as const;
export type 必演时机 = (typeof 必演时机列表)[number];
export const 持久后果状态列表 = ['持续', '已缓解', '已解除', '误记撤销'] as const;
export type 持久后果状态 = (typeof 持久后果状态列表)[number];
export const 波形阶段列表 = ['蓄势', '转折', '收势'] as const;
export type 波形阶段 = (typeof 波形阶段列表)[number];
export const 义务维度列表 = ['伏笔', '命运', '冲突', '两难'] as const;
export type 义务维度 = (typeof 义务维度列表)[number];
export const 义务状态列表 = ['顺延中', '已达成', '已撤下'] as const;
export type 义务状态 = (typeof 义务状态列表)[number];
export const 弧线阶段列表 = ['初始', '裂缝', '挣扎', '抉择', '蜕变', '闭环'] as const;
export type 弧线阶段 = (typeof 弧线阶段列表)[number];
export const 命运状态列表 = ['活跃', '受伤', '离开', '失踪', '死亡'] as const;
export type 命运状态 = (typeof 命运状态列表)[number];
export const 角色定位列表 = ['核心', '配角', '过客'] as const;
export type 角色定位 = (typeof 角色定位列表)[number];
export const 不可逆命运状态: 命运状态[] = ['死亡'];
export const 离场命运状态: 命运状态[] = ['离开', '失踪'];

export interface 证据引用 { 记忆引用: string; 楼层: number; 公开摘要: string; 书名?: string; 条目名?: string; 定位?: '已核' | '待核'; 待核原因?: string; }
export interface 伏笔 {
  编号: number;
  内容: string;
  埋设层: number;
  埋设章: number;
  状态: 伏笔状态;
  回收窗口: string;
  关联冲突: string;
  公开线头?: string;
  幕后真相?: string;
  真相修订原因?: string[];
  埋设证据?: 证据引用[];
  中间回响?: 证据引用[];
  兑现证据?: 证据引用[];
  知情角色?: string[];
  关联角色?: string[];
  目标窗口?: { 最早章: number; 最迟章: number | null };
  兑现条件?: string[];
  候选兑现?: string[];
  消亡原因?: string;
  最后推进章?: number;
  最近催办章?: number;
  延期原因?: string;
  延期到章?: number | null;
  兑现尝试?: 兑现尝试[];
  误导说明?: string;
  误导证据?: 证据引用[];
  书纲ID?: string;
  跨度?: 伏笔跨度;
  埋设场?: number;
  最后回响场?: number;
}
export interface 立场裂缝 { 表面立场: string; 暗中掣肘: string; 倒戈条件: string; 阶段: 裂缝阶段; 证据?: 证据引用[]; 建立场?: number; 最后推进场?: number; }
export interface 两难困境 { 名: string; 当事人: string; 逼迫来源: string; 选项A: string; 选项B: string; 状态: 两难状态; 结果?: string; 建立场?: number; }
export interface 硬倒计时 { 名: string; 截止天: number; 归零后果: string; 可见性: 倒计时可见性; 状态: 倒计时状态; 关联?: string; 建立天?: number; }
export interface 认知错位 { 谁: string; 事项: string; 误信内容: string; 让他深信的证据: string; 真相偏差?: string; 驱使行动: string; 状态: 错位状态; 建立场?: number; }
export interface 因果债 { 名: string; 事由: string; 受害或见证: string; 反噬方向?: string; 状态: 因果债状态; 埋下场?: number; 证据?: 证据引用[]; }
export interface 隐秘暴露 { 隐秘事项: string; 怀疑者: string; 已暴露破绽: string[]; 阶段: 暴露阶段; 下一步试探?: string; 建立场?: number; }
export interface 诱惑交易 { 名: string; 性质?: 交易性质; 筹码来源: string; 当下甜头: string; 隐性代价: string; 状态: 诱惑状态; 建立场?: number; }
export interface 局势退路 { 名: string; 类别: 局势退路类别; 涉及方: string; 脆弱点或变数: string; 状态: 局势退路状态; 建立场?: number; }
export interface 势位与威望 { 名: string; 层级: string; 公开范围: string; 威慑对象: string; 新层级敞口: string; 状态: 势位状态; 建立场?: number; }
export type 必演态 = 必演事件 | '无' | null;
export interface 必演依据 { 来源: '正文原句' | '账本字段'; 锚点: string; }
export interface 必演事件 { 内容: string; 命运: boolean; 角色ID: string; 镜头外: boolean; 既成事实: boolean; 未执行轮: number; 时机?: 必演时机; 若规避?: string; 依据?: 必演依据; }
export interface 知情核对条 { 角色: string; 事: string; 知道吗: '知道' | '不知道' | '不确定'; 证据: string; 处理: string; }
export interface 兑现尝试 { 楼层: number; 章号: number; 证据: 证据引用[]; 结果: '成立' | '待核' | '已撤销'; 说明: string; }
export interface 持久后果 { ID: string; 内容: string; 来源证据: 证据引用[]; 状态: 持久后果状态; 消退证据?: 证据引用[]; 章号?: number; }
export interface 章回 {
  章号: number;
  主题: string;
  计划高潮: string;
  进度: 章回进度;
  起始场?: number;
  收束起始场?: number;
  幕纲?: string[];
  当前幕号?: number;
  中点?: { 类型: '假胜利' | '假失败'; 内容: string; 过了: boolean } | null;
  契约?: 章契约 | null;
}
export interface 章义务 { 维度: 义务维度; 目标引用: string; 窗口: { 最早层: number; 最晚层: number }; 状态: 义务状态; 窗口开启章?: number; 首次入选章?: number; 落空章数?: number; }
export interface 章契约 { 预计场数: number; 章调: string; 波形?: 波形阶段; 义务: 章义务[]; }
export interface 冲突 {
  名: string;
  对立面: string;
  赌注: string;
  强度: number;
  阶段: 冲突阶段;
  下一步: string;
  顶回次数: number;
  最后行动幕?: number;
  最后行动天?: number;
  阶段证据?: 证据引用[];
}
export interface 代价记录 { 楼层: number; 章号: number; 内容: string; 类型?: string; 持久后果ID?: string; 落点?: string; 核验?: '已核' | '存疑'; }
export interface 弧线 {
  角色: string;
  缺口: string;
  阶段: 弧线阶段;
  下一步契机: string;
  阶段证据?: 证据引用[];
}
export interface 角色关系 { 对方ID: string; 关系: string; 未解矛盾: string; 矛盾起始场?: number; }
export interface 命运变迁 { 状态: 命运状态; 楼层: number; 章号: number; 原因: string; 证据: 证据引用[]; }
export interface 角色命运 {
  角色ID: string;
  定位?: 角色定位;
  状态: 命运状态;
  状态证据: 证据引用[];
  状态历史?: 命运变迁[];
  独立目标: string[];
  当前关系: 角色关系[];
  永久后果: string[];
  承诺与债务: string[];
  已知事实引用: string[];
  未竟计划: string[];
  最后变化: 证据引用 | null;
  最后变化楼层?: number;
  持久后果?: 持久后果[];
  位置?: string;
  最后推进幕?: number;
  登场场数?: number;
  立场裂缝?: 立场裂缝 | null;
}
export interface 历史档案 { 伏笔: 伏笔[]; 冲突: 冲突[]; 弧线: 弧线[]; 章回: 章回[]; 角色命运?: 角色命运[]; 归档记录: { 类型: string; 名称: string; 楼层: number; 原因: string }[]; }
export interface 本幕指令 {
  编号: number; 节拍: 节拍; 硬性要求: string; 硬约束?: string[]; 伏笔现场: string; 禁止事项: string; 生成楼层: number; 核验升级次数: number;
  已跳过: boolean; 代码调整: string[]; 档位: number; 红线: string[]; 本幕揭示?: string[]; 必须保留?: string[]; 前情?: string[]; 必演?: 必演态; 知情核对?: 知情核对条[];
}
export interface 张力读数 { 当前: number; 距上次高潮楼层: number; 连续低张力: number; 最近节拍: 节拍[]; }
export interface 章节统计 { 章号: number; 埋设数: number; 回收数: number; 张力峰: number; 张力谷: number; 起伏次数: number; 冲突推进数: number; 受挫数: number; }
export interface 指标账 {
  章节统计: 章节统计[]; 节拍历史: { 楼层: number; 节拍: 节拍 }[]; 张力历史: { 楼层: number; 值: number }[];
  核验: { 总: number; 未执行: number; 世界事实总: number; 世界事实兑现: number; 矛盾轮: number };
  本章累计: 章节统计; 累计埋设: number; 累计了结: number; 已了结编号: number[]; 终值: 判据 | null;
}
export interface 判据 {
  伏笔回收率: number; 伏笔回收率异常: boolean; 张力波形: number[]; 张力峰: number; 张力谷: number; 起伏次数: number; 冲突推进数: number; 受挫次数: number;
  明细: { 埋设数: number; 回收数: number; 累计埋设: number; 累计了结: number; 章节活动埋设: number; 章节活动回收: number; 核验总: number; 核验未执行: number; 核验世界事实总: number; 核验世界事实兑现: number; 核验矛盾轮: number; 已结算章数: number; };
}
export interface 导演账本 {
  版本: number; 章回: 章回 | null; 伏笔: 伏笔[]; 冲突: 冲突[]; 弧线: 弧线[]; 角色命运: 角色命运[]; 历史档案: 历史档案;
  内置记忆?: 导演记忆条[]; 待读队列: 待读项[]; 当前指令: 本幕指令 | null; 张力: 张力读数; 代价: 代价记录[]; 连胜无代价: number;
  世界时间: { 天数: number; 文本: string }; 读者领先: { 事项: string; 哪些角色还不知道: string[]; 建立幕?: number; 最后更新幕?: number }[];
  当前节拍: { 节拍: 节拍; 已持续轮: number } | null; 书纲: 书纲 | null;
  两难困境?: 两难困境[]; 倒计时?: 硬倒计时[]; 认知错位?: 认知错位[]; 因果债?: 因果债[]; 隐秘暴露?: 隐秘暴露[]; 诱惑交易?: 诱惑交易[]; 局势退路?: 局势退路[]; 势位与威望?: 势位与威望[];
  反转记录?: { 场: number; 类型: 反转类型 }[]; 下一伏笔编号: number; 下一指令编号: number; 已分析轮数: number; 量级裁剪?: { 场: number; 条目: string[] };
  上一幕核验?: { 已执行: boolean; 被改变?: boolean; 核验来源?: '明确' | '缺省' | '证据'; 说明: string; 顶回冲突: string; 被阻止证据?: string } | null;
  平静场数: number; 提醒冷却?: Record<string, number>; 终局步: number; 记忆审计: 记忆审计 | null; 已剧终: boolean; 收官请求: boolean;
  指标: 指标账; 待决死亡: boolean; 死亡抉择: 死亡抉择; 续演视角: string; 当前视角: string;
  统计: {
    引擎调用次数: number;
    最后调用: number;
    连续被改变?: number;
    连续被改变冲突?: string;
    连续无证据声称?: number;
    连续无证据声称必演?: string;
    连续已为真矛盾?: number;
    连续已为真矛盾必演?: string;
    未付代价?: number;
  };
  锚点楼层: number; 处理到楼层: number; 清空层: number;
}

export const 统计键列表 = ['引擎调用次数', '最后调用', '连续被改变', '连续被改变冲突', '连续无证据声称', '连续无证据声称必演', '连续已为真矛盾', '连续已为真矛盾必演', '未付代价'] as const;
export const 空统计 = (): 导演账本['统计'] => Object.fromEntries(统计键列表.map(键 => [键, 键.endsWith('冲突') || 键.endsWith('必演') ? '' : 0])) as 导演账本['统计'];
export const 核验键列表 = ['总', '未执行', '世界事实总', '世界事实兑现', '矛盾轮'] as const;

export interface 导演记忆条 { 编码: string; 起始楼层: number; 结束楼层: number; 时间跨度: string; 概览: string; 事实卡: string; 涉及角色?: string[]; 概念?: string[]; 钩子?: string[]; 显著度?: 'milestone' | 'high' | 'normal' | 'low'; }
export interface 待读项 { 记忆引用: string; 理由: string; 目标: string; 入队楼层: number; 已读次数: number; }
export interface 记忆审计 {
  楼层: number; 请求条数: number; 读到条数: number; 缺失: string[]; 歧义: string[]; 索引外: string[]; 扫描书: string[];
  索引条数: number; 纪要字数: number; 失败原因: string; 来源?: 'ACU' | '内置记忆' | '无'; 召回模式?: '全量' | '本地BM25' | '向量混合' | '决策精排'; 主AI召回?: string[]; 预调档条数?: number; 决策精排命中?: number; 时间: number;
}

export const 节拍列表: 节拍[] = ['受挫', '小胜', '阴影', '反转', '兑现伏笔', '高潮', '余波', '日常'];
export const 伏笔状态列表: 伏笔状态[] = ['埋下', '潜伏', '发酵', '待兑现', '已引爆', '已消亡'];
export const 冲突阶段列表: 冲突阶段[] = ['铺垫', '升级', '僵持', '决战', '收束', '已收档'];
export const 章回进度列表: 章回进度[] = ['铺垫', '推进', '收束', '已完结'];

