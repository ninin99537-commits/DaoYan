<template>
  <div ref="rootEl" class="dj-root" :data-theme="theme" :style="根变量">
    <div
      class="dj-orb"
      :class="{ open: panelOpen }"
      :style="orbStyle"
      :data-态="球状态"
      :data-反馈="球反馈"
      :aria-label="球悬停"
      role="button"
      :aria-expanded="panelOpen"
      tabindex="0"
      @pointerenter="显示球气泡()"
      @pointerleave="藏起球气泡()"
      @focus="显示球气泡()"
      @blur="藏起球气泡()"
      @keydown.enter.prevent="onOrbClick"
      @keydown.space.prevent="onOrbClick"
      @pointerdown="onOrbPointerDown"
      @click="onOrbClick"
    >
      <svg class="dj-orb-arc" viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="17.5" pathLength="100" :stroke-dasharray="`${张力弧} 100`" />
      </svg>
      <span v-if="有必演" class="dj-orb-dot" aria-hidden="true"></span>
      <span class="dj-orb-glyph" aria-hidden="true">
        <svg class="dj-mark" viewBox="0 0 24 24">
          <path d="M4 10v4a1 1 0 0 0 1 1h2l7 4V5L7 9H5a1 1 0 0 0-1 1Z" />
          <path d="M17.5 9.5a3.5 3.5 0 0 1 0 5" />
          <path d="M7.5 15v3.5a1.5 1.5 0 0 0 3 0V16" />
        </svg>
      </span>
      <svg class="dj-orb-cut" viewBox="0 0 40 40" aria-hidden="true"><path d="M8.5 31.5 31.5 8.5" /></svg>
    </div>

    <div v-if="panelOpen" ref="panelRef" class="dj-panel" :class="{ 'is-wide': isWide, 'is-narrow': isNarrow, 'is-closing': 收起中 }" :style="panelStyleRef">
      <header ref="headerEl" class="dj-head" @pointerdown="onPanelPointerDown">
        <span class="dj-head-mark" :class="`is-${状态条.级别}`" aria-hidden="true">
          <svg class="i" viewBox="0 0 24 24">
            <path d="M4 10v4a1 1 0 0 0 1 1h2l7 4V5L7 9H5a1 1 0 0 0-1 1Z" /><path d="M17.5 9.5a3.5 3.5 0 0 1 0 5" /><path d="M7.5 15v3.5a1.5 1.5 0 0 0 3 0V16" />
          </svg>
        </span>
        <div class="dj-head-info">
          <span class="dj-title">剧情导演</span>
          <span class="dj-sub">{{ 副标题 }}</span>
        </div>
        <div class="dj-head-ops">
          <button
            v-if="!isNarrow"
            class="dj-x"
            @click="切换大面板"
            :title="isWide ? '切换为紧凑小窗' : '切换为宽敞大面板'"
            :aria-label="isWide ? '切换为紧凑小窗' : '切换为宽敞大面板'"
          >
            <svg v-if="isWide" class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M10 14l-7 7" /></svg>
            <svg v-else class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>
          </button>
          <button class="dj-x dj-theme" @click="切主题" :title="theme === 'dark' ? '切到白天' : '切到深色'" :aria-label="theme === 'dark' ? '切到白天' : '切到深色'">
            <svg v-if="theme === 'dark'" class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19" /></svg>
            <svg v-else class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>
          </button>
          <button class="dj-x" @click="closePanel" title="关闭" aria-label="关闭面板">
            <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>
      </header>

      <div class="dj-tb">
        <div><span>章</span><b>{{ 账本.章回?.章号 ?? '—' }}</b></div>
        <div><span>幕</span><b>{{ 账本.章回 ? `${账本.章回.当前幕号 || 1} / ${(账本.章回.幕纲 || []).length || '—'}` : '—' }}</b></div>
        <div><span>张力</span><b>{{ 账本.张力?.当前 ?? 0 }}</b></div>
        <div><span>世界时间</span><b>{{ 账本.世界时间 ? `第 ${世界天数} 天` : '—' }}</b></div>
      </div>

      <nav class="dj-tabs" aria-label="功能分区">
        <button v-for="页 in 页列表" :key="页" :class="{ on: 当前页 === 页 }" :aria-current="当前页 === 页 ? 'page' : undefined" @click="当前页 = 页">{{ 页 }}</button>
      </nav>

      <main class="dj-body">
        <section v-if="当前页 === '本幕'" class="dj-sec dj-sec-stage">
          <div class="dj-card dj-status dj-span-all" :class="`dj-status-${状态条.级别}`">
            <div class="dj-status-h">
              <b>{{ 状态条.标题 }}</b>
              <button v-if="离线.自动暂停" class="dj-mini" @click="恢复自动接管">恢复自动接管</button>
              <button v-else-if="离线.连败次数 > 0" class="dj-mini" @click="清空离线计数">清除离线计数</button>
              <button v-else-if="最近提示 && (最近提示.type === 'error' || 最近提示.type === 'warning')" class="dj-mini" @click="清除最近提示">知道了</button>
            </div>
            <p class="dj-p">{{ 状态条.明细 }}</p>
            <p v-if="最近提示 && 最近提示.type === 'warning' && 状态条.级别 !== 'warn'" class="dj-hint">最近提醒：{{ 最近提示.message }}</p>
            <!-- 编排中细进度条(不表示真实百分比; 球仍会显示 编排中/出错/离线/剧终) -->
            <div v-if="更新中" class="dj-progress" role="progressbar" aria-label="正在编排本幕"></div>
            <div v-if="剧终 && 待确认危险 !== '清除剧终'" class="dj-actions">
              <button class="dj-btn" @click="待确认危险 = '清除剧终'">清除已剧终（继续游玩）</button>
            </div>
            <div v-else-if="剧终" class="dj-confirm">
              <p class="dj-err-line"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg><span>继续游玩会清掉剧终状态和全书结算成绩单，不能恢复。</span></p>
              <div class="dj-actions">
                <button class="dj-btn danger" @click="确认危险操作">确认继续游玩</button>
                <button class="dj-btn" @click="待确认危险 = ''">取消</button>
              </div>
            </div>
          </div>

          <div v-if="死亡待决" class="dj-card dj-death dj-span-all">
            <div class="dj-card-h">主角死亡 · 当场抉择</div>
            <p class="dj-hint">未抉择前暂停注入新指令。</p>
            <div v-if="!待确认剧终" class="dj-actions">
              <button v-for="项 in 死亡选项" :key="项" class="dj-btn" :class="{ danger: 项 === '剧终结算' }" @click="做死亡抉择(项)">{{ 项 }}</button>
            </div>
            <div v-else class="dj-confirm">
              <p class="dj-err-line"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg><span>确认「剧终结算」？剧终后引擎永久停止（不调引擎、不注入），剧情就此完结。</span></p>
              <div class="dj-actions">
                <button class="dj-btn danger" @click="确认剧终">确认剧终结算</button>
                <button class="dj-btn" @click="待确认剧终 = false">取消</button>
              </div>
            </div>
          </div>

          <div v-if="状态条.级别 === 'calm'" class="dj-card dj-desk">
            <div class="dj-card-h">
              平静中<span class="k">· {{ 玩家纸条.暂缓轮数 > 0 && !设置.导演.平静模式 ? `临时暂缓催戏（剩 ${玩家纸条.暂缓轮数} 轮，到期自动恢复）` : '只记账，不下令' }}</span>
            </div>
            <p class="dj-desk-h">
              <b>已平静 {{ 账本.平静场数 ?? 0 }} 场</b><template v-if="账本.章回"> · 仍停在第 {{ 账本.章回.章号 }} 章《{{ 账本.章回.主题 }}》</template>
            </p>
            <p class="dj-p">这一段由你写：正文 AI 拿不到节拍、剧情参考、「本幕已确定」，也不会被催着收线。它只从「编剧备忘」看到已经公开的后果（谁死了、谁走了、什么不能反悔）。</p>
            <p class="dj-hint">
              账本里 {{ 账本.伏笔.length }} 条伏笔照常记着。<template v-if="到期待办.length">其中 {{ 到期待办.length }} 条按窗口已经该处理了，但<b>平静期不催</b> —— 关掉开关后会一条条安排，不会一次全放。</template><template v-else>没有到期的，放心过。</template>
            </p>
            <p class="dj-hint">章号为什么不动：伏笔的「最迟章」按章算，章停住它们就不会因为你过日子而过期。</p>
          </div>

          <div v-if="!冷启动中 && 状态条.级别 !== 'calm' && !平静刚结束" class="dj-card dj-desk">
            <div class="dj-card-h">导演台</div>
            <p v-if="账本.章回" class="dj-desk-h">
              <b>第 {{ 账本.章回.章号 }} 章</b>《{{ 账本.章回.主题 }}》
              <span v-if="(账本.章回.幕纲 || []).length" class="dj-pips" :title="`第 ${账本.章回.当前幕号 || 1} / ${(账本.章回.幕纲 || []).length} 幕`"><i v-for="n in (账本.章回.幕纲 || []).length" :key="n" :class="{ on: n <= (账本.章回.当前幕号 || 1) }"></i></span>
              <span v-if="账本.当前指令" class="dj-tag">{{ 账本.当前指令.节拍 }}</span>
            </p>
            <p v-if="本章进度 || 账本.世界时间" class="dj-desk-sub">
              <span v-if="账本.世界时间?.文本">{{ 账本.世界时间.文本 }}</span>
              <span v-if="本章进度" class="dj-desk-sep">{{ 本章进度 }}</span>
            </p>
            <p v-if="必演对象" class="dj-must">
              <span class="dj-must-k">本幕已确定</span>{{ 必演对象.内容 }}<template v-if="必演对象.镜头外">（镜头外）</template><template v-if="必演对象.既成事实">（按既成事实写）</template>
              <span class="dj-must-meta">
                <span class="dj-tag">{{ 必演时机文本 }}</span>
                <template v-if="必演若规避"><br />若规避：{{ 必演若规避 }}</template>
                <template v-if="必演依据"><br />依据：{{ 必演依据.来源 }} · {{ 必演依据.锚点 }}</template>
                <template v-else><br /><em class="dj-warn-text">依据未写（面板标黄：这一手凭什么成立说不清）</em></template>
              </span>
            </p>
            <div v-if="账本.上一幕核验" class="dj-know is-fold" :class="{ open: 展开集.includes('核验') }">
              <div class="dj-know-h" role="button" tabindex="0" :aria-expanded="展开集.includes('核验')" @click="切展开('核验')" @keydown.enter.prevent="切展开('核验')" @keydown.space.prevent="切展开('核验')">上一轮核验（导演怎么判的 / 代码怎么核的）</div>
              <p class="dj-muted">
                <span class="dj-tag">{{ 账本.上一幕核验.已执行 ? '已执行' : '未执行' }}</span>
                <span v-if="账本.上一幕核验.被改变" class="dj-tag warn">被改变</span>
                <template v-if="账本.上一幕核验.核验来源">来源={{ 账本.上一幕核验.核验来源 }}</template>
                <template v-if="账本.上一幕核验.顶回冲突"> · 顶回「{{ 账本.上一幕核验.顶回冲突 }}」</template>
              </p>
              <p v-if="账本.上一幕核验.说明" class="dj-muted">说明：{{ 截断核验文本(账本.上一幕核验.说明) }}</p>
              <p v-if="账本.上一幕核验.被阻止证据" class="dj-muted dj-warn-text">被阻止证据：「{{ 截断核验文本(账本.上一幕核验.被阻止证据) }}」</p>
            </div>
            <div v-if="(账本.当前指令?.知情核对 ?? []).length" class="dj-know is-fold" :class="{ open: 展开集.includes('知情') }">
              <div class="dj-know-h" v-bind="折头('知情')">知情核对（导演自查：这件事他知道吗）</div>
              <p v-for="(条, i) in 账本.当前指令?.知情核对 ?? []" :key="i" class="dj-muted">
                <span class="dj-tag">{{ 条.知道吗 }}</span>{{ 条.角色 }}<template v-if="条.事">：{{ 条.事 }}</template><template v-if="条.证据">（凭{{ 条.证据 }}）</template><template v-if="条.处理"> → {{ 条.处理 }}</template>
              </p>
            </div>
            <p v-if="(账本.当前指令?.硬约束 ?? []).length || 账本.当前指令?.硬性要求" class="dj-p">{{ 首行((账本.当前指令?.硬约束 ?? [])[0] ?? 账本.当前指令?.硬性要求 ?? '') }}</p>
            <div v-if="账本.章回?.契约" class="dj-know is-fold" :class="{ open: 展开集.includes('契约') }">
              <div class="dj-know-h" role="button" tabindex="0" :aria-expanded="展开集.includes('契约')" @click="切展开('契约')" @keydown.enter.prevent="切展开('契约')" @keydown.space.prevent="切展开('契约')">
                <b>本章契约</b><span class="dj-tag">{{ 账本.章回.契约.波形 || '蓄势' }}</span>
                <span class="dj-muted">预计 {{ 账本.章回.契约.预计场数 }} 场<span v-if="账本.章回.契约.章调" class="dj-fold-more"> · 章调：{{ 账本.章回.契约.章调 }}</span></span>
              </div>
              <p v-for="义 in 账本.章回.契约.义务 || []" :key="义.目标引用" class="dj-muted">
                <span class="dj-tag" :class="{ warn: 义.状态 === '已撤下' }">{{ 义务实时状态(义) }}</span>
                <b>{{ 义.目标引用 }}</b>
                <span>（{{ 义.维度 }} · 窗 {{ 义.窗口?.最早层 ?? '?' }}~{{ 义.窗口?.最晚层 ?? '?' }}<template v-if="义.落空章数"> · 落空 {{ 义.落空章数 }}/2 章</template>）</span>
                <button v-if="义.状态 !== '已撤下' && 义务实时状态(义) !== '已达成'" class="dj-mini" @click="撤下契约义务(义.目标引用)">撤下</button>
                <button v-else-if="义.状态 === '已撤下'" class="dj-mini" @click="恢复契约义务(义.目标引用)">恢复</button>
              </p>
              <p v-if="!(账本.章回.契约.义务 || []).length" class="dj-muted">本章契约还没有义务。</p>
              <div class="dj-desk-edit">
                <button class="dj-mini" :aria-expanded="展开集.includes('改契约')" @click="切展开('改契约')"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4l10-10-4-4L4 16v4Z" /><path d="M13.5 6.5l4 4" /></svg>{{ 展开集.includes('改契约') ? '收起契约编辑' : '改本章契约' }}</button>
              </div>
              <div v-if="展开集.includes('改契约')" class="dj-desk-form">
                <div class="dj-inline">
                  <label class="dj-field inline">预计场数<input v-model.number="契约草稿.预计场数" type="number" min="1" max="40" /></label>
                  <label class="dj-field">章调<input v-model="契约草稿.章调" class="dj-input" placeholder="如：冬夜压城、表面平静暗流涌动" /></label>
                </div>
                <div class="dj-inline">
                  <input v-model="契约草稿.新增引用" class="dj-input" placeholder="新增义务：伏笔#5 / 冲突:名 / 角色:ID / 两难:名" @keyup.enter="新增契约义务" />
                  <button class="dj-btn" @click="新增契约义务">新增义务</button>
                </div>
                <div class="dj-inline"><button class="dj-btn" @click="保存契约草稿">保存章调与场数</button><button class="dj-mini" @click="重置契约草稿">还原</button></div>
                <p class="dj-hint">契约是当前生效的编排载体，改完会立即重新注入给正文 AI。</p>
              </div>
            </div>
            <div v-if="账本.章回?.中点?.内容 || 收官请求" class="dj-know is-fold" :class="{ open: 展开集.includes('中点') }">
              <div class="dj-know-h" v-bind="折头('中点')">中点与终局</div>
              <p v-if="账本.章回?.中点?.内容" class="dj-muted"><span class="dj-tag">{{ 账本.章回.中点.过了 ? '中点·已兑现' : '中点·未兑现' }}</span>{{ 账本.章回.中点.类型 }}：{{ 账本.章回.中点.内容 }}</p>
              <p v-if="收官请求" class="dj-muted"><span class="dj-tag">终局</span>第 {{ 终局步 }}/5 步</p>
            </div>
            <div class="dj-tension"><b class="dj-tension-v">{{ 账本.张力?.当前 ?? 0 }}</b><span>/10</span><div class="dj-bar"><i :style="{ width: ((账本.张力?.当前 ?? 0) * 10) + '%' }"></i></div></div>
            <div class="dj-beats"><span v-for="(b, i) in (账本.张力?.最近节拍 ?? [])" :key="i" class="dj-beat">{{ b }}</span></div>
            <template v-if="账本.当前指令 && (!账本.章回?.契约 || 收官请求)">
              <div class="dj-desk-edit">
                <button class="dj-mini" :aria-expanded="展开集.includes('改这一层')" @click="切展开('改这一层')"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4l10-10-4-4L4 16v4Z" /><path d="M13.5 6.5l4 4" /></svg>{{ 展开集.includes('改这一层') ? '收起编辑' : '改这一层' }}</button>
              </div>
              <div v-if="展开集.includes('改这一层')" class="dj-desk-form">
                <div class="dj-field"><span>节拍</span>
                  <div class="dj-ctl-dd">
                    <button class="dj-select dj-ctl-dd-btn" aria-haspopup="listbox" :aria-expanded="打开的下拉 === '节拍'" @click="切下拉('节拍')" @keydown.esc="打开的下拉 = ''"><span class="dj-ctl-val">{{ 指令草稿.节拍 }}</span><span class="dj-ctl-caret" aria-hidden="true"></span></button>
                    <ul v-if="打开的下拉 === '节拍'" class="dj-ctl-list" role="listbox" aria-label="本幕节拍"><li v-for="b in 节拍列表" :key="b" role="option" tabindex="0" :aria-selected="b === 指令草稿.节拍" v-bind="下拉项(() => { 指令草稿.节拍 = b })">{{ b }}</li></ul>
                  </div>
                </div>
                <label class="dj-field">本幕已确定（留空 = 这一幕没有确定事件）<textarea v-model="指令草稿.必演内容" class="dj-input" rows="2" placeholder="例如：Lim 当场翻脸，把信撕了扔在你脸上"></textarea></label>
                <div class="dj-inline">
                  <label class="dj-check"><input type="checkbox" v-model="指令草稿.必演镜头外" :aria-checked="!!指令草稿.必演镜头外" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>镜头外（正文只演“得知”）</label>
                  <label class="dj-check"><input type="checkbox" v-model="指令草稿.必演既成事实" :aria-checked="!!指令草稿.必演既成事实" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>按既成事实写</label>
                </div>
                <label class="dj-field">硬性要求（这一段要写成什么样）<textarea v-model="指令草稿.硬性要求" class="dj-input" rows="4"></textarea></label>
                <div class="dj-inline"><button class="dj-btn" @click="保存指令草稿">应用到这一层</button><button class="dj-mini" @click="重置指令草稿">还原</button></div>
                <p class="dj-hint">改完立刻重新注入，下一段正文按改后的演。<b>只影响这一层</b>——下一轮编排会重新生成指令。</p>
              </div>
            </template>
          </div>

          <div class="dj-card">
            <div class="dj-card-h">{{ 状态条.级别 === 'calm' ? '发给正文 AI 的内容' : '发给正文 AI 的指令' }}<span v-if="账本.当前指令 && 状态条.级别 !== 'calm' && !平静刚结束" class="k">· 第 {{ 账本.当前指令.编号 }} 道</span></div>
            <template v-if="指令预览">
              <button class="dj-ctl-disc" :aria-expanded="展开集.includes('指令全文')" @click="切展开('指令全文')">
                <span class="dj-ctl-caret" aria-hidden="true"></span>指令全文<span class="dj-ctl-n">{{ 展开集.includes('指令全文') ? '收起' : '展开' }}</span>
              </button>
              <div class="dj-ctl-disc-body" :class="{ open: 展开集.includes('指令全文') }"><pre class="dj-pre">{{ 指令预览 }}</pre></div>
            </template>
            <p v-else class="dj-empty"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h.01" /></svg>{{ 冷启动提示 }}</p>
            <div v-if="代码调整.length" class="dj-adjust">
              <div class="dj-adjust-h">本轮代码规则触发（{{ 代码调整.length }}）</div>
              <ul class="dj-adjust-list"><li v-for="(项, i) in 代码调整" :key="i">{{ 项 }}</li></ul>
            </div>
            <div v-if="待确认危险 !== '清空' && 待确认危险 !== '清理世界书'" class="dj-actions dj-actions-split">
              <div class="dj-actions-main">
                <button v-if="更新中" class="dj-btn danger" title="中断本次编排, 不会写入任何数据" @click="updatingStore.cancel()">中断编排</button>
                <button v-else class="dj-btn dj-btn-primary" title="这一层已经推过就撤掉重排，没推过就直接编排（会调用一次接口）" @click="手动推进">重新推进</button>
                <button class="dj-btn" :disabled="!账本.当前指令 || 状态条.级别 === 'calm'" :title="状态条.级别 === 'calm' ? '平静模式不下令，没有可跳过的指令（跳过会让那条命运必演被丢掉）' : '这一幕不按导演指令演（不调用接口）'" @click="跳过本幕"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>跳过本幕</button>
              </div>
              <div class="dj-actions-danger">
                <button class="dj-btn danger" :disabled="更新中" :title="更新中 ? '编排中不能清空，先中断编排' : '删掉这个聊天的全部导演记录'" @click="待确认危险 = '清空'">清空账本</button>
                <button class="dj-btn danger" title="删除世界书里所有导演条目(含旧版本命名), 不影响你自己的条目" @click="待确认危险 = '清理世界书'">清理世界书条目</button>
              </div>
            </div>
            <div v-else class="dj-confirm">
              <p class="dj-err-line"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg><span>{{ 待确认危险 === '清空' ? '清空这个聊天的全部导演记录（章回、伏笔、人物、书纲进度）？不能撤销，之后从下一条消息重新开始记。' : '删除世界书里所有导演写的条目？不能撤销；你自己的条目不受影响，开着导演的话下一轮会重新写备忘。' }}</span></p>
              <div class="dj-actions">
                <button class="dj-btn danger" @click="确认危险操作">{{ 待确认危险 === '清空' ? '确认清空' : '确认删除' }}</button>
                <button class="dj-btn" @click="待确认危险 = ''">取消</button>
              </div>
            </div>
          </div>

          <div class="dj-card dj-span-all is-fold" :class="{ open: 展开集.includes('纸条') }">
            <div class="dj-card-h" v-bind="折头('纸条')">给导演递纸条<span class="k">临时场外纠偏，到期自动失效</span></div>
            <div class="dj-inline">
              <input v-model="纸条输入" class="dj-input" placeholder="例：这两轮想纯水感情戏别催主线 / 刚才那句是玩梗别记伏笔" @keyup.enter="提交玩家纸条" />
              <button v-for="n in [1, 2, 3]" :key="n" class="dj-mini dj-mini-flat" :class="{ 'is-on': 纸条轮数选项 === n }" @click="纸条轮数选项 = n">{{ n === 1 ? '下1轮' : `${n}轮` }}</button>
              <button class="dj-btn" @click="提交玩家纸条">递纸条</button>
            </div>
            <p v-if="玩家纸条.内容 && 玩家纸条.剩余轮数 > 0" class="dj-muted">
              <span class="dj-tag">生效中 · 剩 {{ 玩家纸条.剩余轮数 }} 轮</span>
              {{ 玩家纸条.内容 }}
              <button class="dj-mini dj-mini-flat" @click="撤回玩家纸条">撤回</button>
            </p>
            <div class="dj-inline dj-note-calm-row">
              <span class="dj-muted">快捷意图：</span>
              <button v-for="项 in 快捷纸条意图" :key="项.标" class="dj-mini dj-mini-flat" @click="填快捷纸条(项.文)">{{ 项.标 }}</button>
            </div>
            <div class="dj-inline dj-note-calm-row">
              <span class="dj-muted">临时暂缓催戏（到期自动恢复）：</span>
              <button class="dj-mini dj-mini-flat" :class="{ 'is-on': 玩家纸条.暂缓轮数 === 2 }" @click="设暂缓催戏(2)">暂缓 2 轮</button>
              <button class="dj-mini dj-mini-flat" :class="{ 'is-on': 玩家纸条.暂缓轮数 === 3 }" @click="设暂缓催戏(3)">暂缓 3 轮</button>
              <button v-if="玩家纸条.暂缓轮数 > 0" class="dj-mini dj-mini-flat" @click="设暂缓催戏(0)">立即恢复</button>
              <span v-if="玩家纸条.暂缓轮数 > 0" class="dj-tag">暂缓中 · 剩 {{ 玩家纸条.暂缓轮数 }} 轮</span>
            </div>
          </div>

          <div v-if="活跃冲突.length" class="dj-card is-fold" :class="{ open: 展开集.includes('冲突') }">
            <div class="dj-card-h" v-bind="折头('冲突')">活跃冲突<span class="k">{{ 活跃冲突.length }} 条</span></div>
            <div v-for="c in 活跃冲突" :key="c.名" class="dj-row">
              <div class="dj-row-h">
                <b>{{ c.名 }}</b><span class="dj-tag">{{ c.阶段 }}</span>
                <span class="dj-meter" :title="`强度 ${c.强度}/10`"><span>强度</span><span class="num">{{ c.强度 }}</span><span class="dj-bar"><i :style="{ width: Math.min(100, Math.max(0, c.强度 * 10)) + '%' }"></i></span></span>
              </div>
              <p class="dj-p"><span class="dj-k">下一步</span>{{ c.下一步 }}</p>
            </div>
          </div>
        </section>

        <section v-else-if="当前页 === '书纲'" class="dj-sec">
          <div class="dj-card">
            <div class="dj-card-h">书纲<span class="k">· 只有导演和你看得到，不会发给正文 AI</span></div>
            <template v-if="!书纲已揭开">
              <p class="dj-p">书纲里是这本书最后要揭开的真相。想自己玩出意外，就别点开。</p>
              <div class="dj-actions"><button class="dj-btn" @click="书纲已揭开 = true"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>查看书纲</button></div>
            </template>
            <p v-else-if="!账本.书纲" class="dj-empty">还没有书纲。{{ 书纲覆盖.请求重写 ? '已请求生成，下一轮推进时导演会写。' : `导演会在第 ${设置.导演.接管轮数} 轮推进时写（老聊天在下一轮推进时根据已有剧情反推）。` }}</p>
            <template v-else>
              <div v-for="项 in 书纲顶层配置" :key="项.字段" class="dj-field">
                <label>{{ 项.标题 }}<span v-if="项.说明" class="dj-muted">{{ 项.说明 }}</span></label>
                <input class="dj-input" :value="项.值" :placeholder="项.占位" @change="改书纲顶层字段(项.字段, ($event.target as HTMLInputElement).value)" />
                <p v-if="项.提示" class="dj-hint">{{ 项.提示 }}</p>
              </div>
              <p v-if="!账本.书纲.深层真相.length" class="dj-empty">导演还没写深层真相。可以点下面「整份重写」让它下一轮补上。</p>
              <div v-for="t in 账本.书纲.深层真相" :key="t.ID" class="dj-row">
                <b>真相 {{ t.ID }}</b><span class="dj-tag">{{ t.状态 }}</span><span v-if="t.锁定" class="dj-tag">已锁定</span><span v-if="t.来源 === '用户'" class="dj-tag">你改过</span>
                <span class="dj-muted">已挂伏笔：{{ (书纲挂靠[t.ID] || []).map(n => '#' + n).join('、') || '还没有' }}</span>
                <template v-if="t.状态 !== '已废弃'">
                  <textarea class="dj-input" rows="2" :value="t.真相" @change="改真相(t.ID, '真相', ($event.target as HTMLTextAreaElement).value)"></textarea>
                  <div class="dj-field"><label>揭晓时机</label><input class="dj-input" :value="t.揭晓时机" @change="改真相(t.ID, '揭晓时机', ($event.target as HTMLInputElement).value)" /></div>
                  <p v-if="t.线索计划.length" class="dj-muted">线索计划：{{ t.线索计划.join('；') }}</p>
                  <div class="dj-actions">
                    <button class="dj-btn" @click="切锁定(t.ID, !t.锁定)">{{ t.锁定 ? '解锁' : '锁定（导演不能改）' }}</button>
                    <button v-if="待否决 !== t.ID" class="dj-btn danger" @click="待否决 = t.ID; 否决原因 = ''">否决重写</button>
                  </div>
                  <div v-if="待否决 === t.ID" class="dj-field">
                    <label>为什么不要它（可空，导演重写时参考）</label>
                    <input v-model="否决原因" class="dj-input" placeholder="比如：太俗套 / 和人设冲突" />
                    <div class="dj-actions"><button class="dj-btn danger" @click="否决真相(t.ID)">确认否决</button><button class="dj-btn" @click="待否决 = ''">取消</button></div>
                  </div>
                </template>
                <p v-else class="dj-muted">{{ t.真相 }}（{{ t.修订原因[t.修订原因.length - 1] || '已废弃' }}）</p>
              </div>
              <template v-if="(账本.书纲.软肋与执念 || []).length">
                <div class="dj-card-h" style="margin-top:10px">软肋与执念<span class="k">· 生活幕养厚，两难与背叛瞄准它们</span></div>
                <p class="dj-p">{{ (账本.书纲.软肋与执念 || []).join('；') }}</p>
              </template>
              <template v-if="账本.书纲.宿命镜像?.谁">
                <div class="dj-card-h" style="margin-top:10px">宿命镜像<span class="k">· 主角“若不守底线会变成的人”</span></div>
                <p class="dj-p"><b>{{ 账本.书纲.宿命镜像.谁 }}</b>｜相似起点：{{ 账本.书纲.宿命镜像.相似起点 || '—' }}｜相反抉择：{{ 账本.书纲.宿命镜像.相反抉择 || '—' }}</p>
              </template>
              <template v-if="账本.书纲.人物暗线.length">
                <div class="dj-card-h" style="margin-top:10px">人物暗线</div>
                <div v-for="r in 账本.书纲.人物暗线" :key="r.角色ID" class="dj-row"><b>{{ r.角色ID }}</b><p class="dj-p">{{ r.暗线 }}</p></div>
              </template>
              <div class="dj-actions">
                <button v-if="!待确认重写书纲" class="dj-btn" :disabled="书纲覆盖.请求重写" @click="待确认重写书纲 = true">{{ 书纲覆盖.请求重写 ? '已请求重写（下一轮生效）' : '整份重写' }}</button>
                <template v-else>
                  <span class="dj-p">锁定和你改过的保留，其余由导演重写；已埋的伏笔不删。</span>
                  <button class="dj-btn danger" @click="请求重写书纲">确认重写</button><button class="dj-btn" @click="待确认重写书纲 = false">取消</button>
                </template>
                <button class="dj-btn" @click="书纲已揭开 = false">收起</button>
              </div>
            </template>
          </div>
        </section>

        <section v-else-if="当前页 === '账本'" class="dj-sec dj-sec-ledger">
          <div v-if="剧终 && 终值" class="dj-card dj-final dj-span-all">
            <div class="dj-card-h">全书结算（定格在落幕那一刻）</div>
            <div class="dj-metrics">
              <span class="dj-metric"><b :class="{ 'dj-bad': 终值.伏笔回收率异常 }">{{ 回收率文本of(终值) }}</b>伏笔回收率<em>已了结 {{ 终值.明细.累计了结 }}/{{ 终值.明细.累计埋设 }}</em></span>
              <span class="dj-metric"><b>{{ 张力文本(终值.张力峰) }}/{{ 张力文本(终值.张力谷) }}</b>张力峰/谷<em>起伏 {{ 终值.起伏次数 }} 次</em></span>
              <span class="dj-metric"><b>{{ 终值.冲突推进数 }}</b>冲突推进<em>{{ 终值.明细.已结算章数 }} 章记账</em></span>
              <span class="dj-metric"><b>{{ 终值.受挫次数 }}</b>受挫次数</span>
              <span class="dj-metric"><b>{{ 执行率计数(终值.明细) }}</b>核验<em>施压 {{ 终值.明细.核验总 }}<template v-if="终值.明细.核验未执行"> · 漏写 {{ 终值.明细.核验未执行 }}</template><template v-if="终值.明细.核验世界事实总"> · 世界事实 {{ 终值.明细.核验世界事实兑现 }}/{{ 终值.明细.核验世界事实总 }}</template><template v-if="终值.明细.核验矛盾轮"> · 矛盾 {{ 终值.明细.核验矛盾轮 }}</template></em></span>
            </div>
          </div>
          <p class="dj-hint dj-span-all">修笔：直接改下面的状态就会保存（删掉中间楼层后，用来手动纠正）。</p>
          <div class="dj-card">
            <div class="dj-card-h">章回</div>
            <template v-if="账本.章回">
              <p><b>第 {{ 账本.章回.章号 }} 章</b>《{{ 账本.章回.主题 }}》<span class="dj-tag">{{ 账本.章回.进度 }}</span></p>
              <p class="dj-muted dj-fold" :class="{ 'dj-folded': 章回可点() }" :role="章回可点() ? 'button' : undefined" :tabindex="章回可点() ? 0 : undefined" :title="章回可点() ? 揭开提示(章回折叠中()) : undefined" @click="章回可点() && 点开(章回键)" @keydown.enter.prevent="章回可点() && 点开(章回键)" @keydown.space.prevent="章回可点() && 点开(章回键)">
                <svg v-if="章回可点()" class="i dj-fold-icon" viewBox="0 0 24 24" aria-hidden="true">
                  <template v-if="章回折叠中()"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></template>
                  <template v-else><path d="M3 3l18 18" /><path d="M10.6 5.2A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1" /><path d="M6.3 6.4A17.4 17.4 0 0 0 2 12s3.6 7 10 7a10.6 10.6 0 0 0 4-.8" /></template>
                </svg>计划高潮：{{ 章回折叠中() ? 折叠文案('章回') : (账本.章回?.计划高潮 || '—') }}</p>
            </template>
            <p v-else class="dj-empty">还没有章回。导演从第 {{ 设置.导演.接管轮数 }} 轮开始分章。</p>
          </div>

          <div class="dj-card">
            <div class="dj-card-h">伏笔账</div>
            <p class="dj-hint">每条伏笔的证据（记忆插件里的条目编号）和幕后真相只在这里显示；发给正文 AI 的只有「公开线头」。「场」= 导演编排的第几次。</p>
            <div v-for="s in 账本.伏笔" :key="s.编号" class="dj-row">
              <b>#{{ s.编号 }}</b>
              <div class="dj-ctl-dd">
                <button class="dj-select dj-ctl-dd-btn" aria-haspopup="listbox" :aria-expanded="打开的下拉 === '伏' + s.编号" @click="切下拉('伏' + s.编号)" @keydown.esc="打开的下拉 = ''"><span class="dj-ctl-val">{{ s.状态 }}</span><span class="dj-ctl-caret" aria-hidden="true"></span></button>
                <ul v-if="打开的下拉 === '伏' + s.编号" class="dj-ctl-list" role="listbox" aria-label="伏笔状态">
                  <li v-for="st in 伏笔状态列表" :key="st" role="option" tabindex="0" :aria-selected="st === s.状态" v-bind="下拉项(() => 改伏笔状态(s.编号, st))">{{ st }}</li>
                </ul>
              </div>
              <span class="dj-muted">{{ s.回收窗口 || '—' }}</span>
              <div v-if="时间轴(s)" class="dj-tl" :class="{ warn: 时间轴(s)!.该回响 }">
                <span class="dj-tl-k">{{ 时间轴(s)!.跨度 }}线{{ s.书纲ID ? ' · 挂书纲 ' + s.书纲ID : '' }}</span>
                <span class="dj-tl-bar"><i :style="{ width: 时间轴(s)!.比例 + '%' }"></i></span>
                <span class="dj-tl-n">第 {{ 时间轴(s)!.埋设场 }} 场埋<template v-if="时间轴(s)!.最后回响场"> · 第 {{ 时间轴(s)!.最后回响场 }} 场回响</template> · 隔 {{ 时间轴(s)!.隔 }} 场<template v-if="时间轴(s)!.回响线">/{{ 时间轴(s)!.回响线 }}</template></span>
              </div>
              <p class="dj-p dj-fold" :class="{ 'dj-folded': 伏笔可点(s) }" :role="伏笔可点(s) ? 'button' : undefined" :tabindex="伏笔可点(s) ? 0 : undefined" :title="伏笔可点(s) ? 揭开提示(伏笔折叠中(s)) : undefined" @click="伏笔可点(s) && 点开(伏笔键(s.编号))" @keydown.enter.prevent="伏笔可点(s) && 点开(伏笔键(s.编号))" @keydown.space.prevent="伏笔可点(s) && 点开(伏笔键(s.编号))">
                <svg v-if="伏笔可点(s)" class="i dj-fold-icon" viewBox="0 0 24 24" aria-hidden="true">
                  <template v-if="伏笔折叠中(s)"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></template>
                  <template v-else><path d="M3 3l18 18" /><path d="M10.6 5.2A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1" /><path d="M6.3 6.4A17.4 17.4 0 0 0 2 12s3.6 7 10 7a10.6 10.6 0 0 0 4-.8" /></template>
                </svg>{{ 伏笔折叠中(s) ? 折叠文案('伏笔') : s.内容 }}</p>
              <p v-if="s.公开线头" class="dj-muted">公开线头：{{ s.公开线头 }}</p>
              <p v-if="s.幕后真相 && !伏笔折叠中(s)" class="dj-muted">幕后真相：{{ s.幕后真相 }}<template v-if="(s.真相修订原因 || []).length">（修订：{{ (s.真相修订原因 || []).join('；') }}）</template></p>
              <p v-if="(s.埋设证据 || []).length || (s.中间回响 || []).length || (s.兑现证据 || []).length" class="dj-muted">
                证据：
                <template v-for="(组, gi) in 伏笔证据组(s)" :key="组.类">
                  {{ gi > 0 ? '｜' : '' }}{{ 组.类 }} {{ 证据行(组.列, 证据展开中(s.编号, 组.类)) }}<button v-if="组.列.length > 3" class="dj-mini dj-ev-more" @click="切换证据展开(s.编号, 组.类)">{{ 证据展开中(s.编号, 组.类) ? '收起' : `展开 ${组.列.length} 条` }}</button>
                </template>
              </p>
              <p v-if="(s.兑现条件 || []).length && !伏笔折叠中(s)" class="dj-muted">兑现条件：{{ (s.兑现条件 || []).join('；') }}</p>
              <p v-if="(s.候选兑现 || []).length && !伏笔折叠中(s)" class="dj-muted">候选兑现：{{ (s.候选兑现 || []).join('；') }}</p>
            </div>
            <p v-if="!(账本.伏笔 || []).length" class="dj-empty">还没有伏笔。导演会在第 {{ 设置.导演.接管轮数 }} 轮开始埋。</p>
            <p v-if="(账本.历史档案?.伏笔 || []).length" class="dj-muted">已归档 {{ 账本.历史档案.伏笔.length }} 条（已引爆/已消亡，保留完整证据链；不占活跃工作集）</p>
          </div>

          <div class="dj-card is-fold" :class="{ open: 展开集.includes('冲突账') }">
            <div class="dj-card-h" v-bind="折头('冲突账')">冲突账<span class="k">{{ (账本.冲突 || []).length }} 条</span></div>
            <div v-for="c in 账本.冲突" :key="c.名" class="dj-row">
              <b>{{ c.名 }}</b>
              <div class="dj-ctl-dd">
                <button class="dj-select dj-ctl-dd-btn" aria-haspopup="listbox" :aria-expanded="打开的下拉 === '冲' + c.名" @click="切下拉('冲' + c.名)" @keydown.esc="打开的下拉 = ''"><span class="dj-ctl-val">{{ c.阶段 }}</span><span class="dj-ctl-caret" aria-hidden="true"></span></button>
                <ul v-if="打开的下拉 === '冲' + c.名" class="dj-ctl-list" role="listbox" aria-label="冲突阶段">
                  <li v-for="st in 冲突阶段列表" :key="st" role="option" tabindex="0" :aria-selected="st === c.阶段" v-bind="下拉项(() => 改冲突阶段(c.名, st))">{{ st }}</li>
                </ul>
              </div>
              <p class="dj-p">赌注：{{ c.赌注 || '—' }}｜下一步：{{ c.下一步 || '—' }}</p>
            </div>
            <p v-if="!(账本.冲突 || []).length" class="dj-empty">还没有登记冲突。</p>
          </div>

          <div class="dj-card is-fold" :class="{ open: 展开集.includes('弧线') }">
            <div class="dj-card-h" v-bind="折头('弧线')">角色弧线<span class="k">{{ (账本.弧线 || []).length }} 条</span></div>
            <div v-for="a in 账本.弧线" :key="a.角色" class="dj-row">
              <b>{{ a.角色 }}</b>
              <div class="dj-ctl-dd">
                <button class="dj-select dj-ctl-dd-btn" aria-haspopup="listbox" :aria-expanded="打开的下拉 === '弧' + a.角色" @click="切下拉('弧' + a.角色)" @keydown.esc="打开的下拉 = ''"><span class="dj-ctl-val">{{ a.阶段 }}</span><span class="dj-ctl-caret" aria-hidden="true"></span></button>
                <ul v-if="打开的下拉 === '弧' + a.角色" class="dj-ctl-list" role="listbox" aria-label="角色弧线阶段">
                  <li v-for="st in 弧线阶段列表" :key="st" role="option" tabindex="0" :aria-selected="st === a.阶段" v-bind="下拉项(() => 改弧线阶段(a.角色, st))">{{ st }}</li>
                </ul>
              </div>
              <p class="dj-p">缺口：{{ a.缺口 || '—' }}｜契机：{{ a.下一步契机 || '—' }}</p>
            </div>
            <p v-if="!(账本.弧线 || []).length" class="dj-empty">还没有角色弧线。</p>
          </div>

          <div class="dj-card is-fold" :class="{ open: 展开集.includes('命运册') }">
            <div class="dj-card-h" v-bind="折头('命运册')">
              角色命运册
              <span class="k">活跃 {{ (账本.角色命运 || []).length }} 人<template v-if="(账本.历史档案?.角色命运 || []).length">（已收档 {{ (账本.历史档案?.角色命运 || []).length }} 名过客）</template></span>
            </div>
            <p class="dj-hint">死亡、离场、永久后果与未解矛盾会约束后续每一幕，不会因为弧线闭环而消失。角色揭露真名可点「改名」全账本同步，过客可点「收档」或删掉已两讫的关系。</p>
            <div v-for="m in 账本.角色命运 || []" :key="m.角色ID" class="dj-row dj-fate" :class="命运状态类(m.状态)">
              <b>{{ m.角色ID }}</b>
              <span class="dj-tag dj-fate-st">{{ m.状态 }}</span>
              <span v-if="m.登场场数" class="dj-muted">登场 {{ m.登场场数 }} 场</span>
              <span v-if="m.位置" class="dj-muted">{{ m.位置 }}</span>
              <span class="dj-fate-ops">
                <button class="dj-mini dj-mini-flat" title="修改角色名并全账本同步（如 沈丫头 → 沈小满；目标已存在时自动合并）" @click="开始改角色名(m.角色ID)">改名</button>
                <button v-if="m.状态 === '活跃' && m.角色ID !== 账本.当前视角" class="dj-mini dj-mini-flat" title="将已淡出的过客移入历史档案（不删数据，重出场可自动恢复）" @click="收档角色(m.角色ID)">收档</button>
                <button class="dj-mini dj-mini-flat dj-protect" :class="{ on: 受保护(m.角色ID) }" :aria-pressed="受保护(m.角色ID)" :title="受保护(m.角色ID) ? '在保护名单里：不会死、不会离开。点一下移出' : '加入保护名单：之后不会死、不会离开'" @click="切保护(m.角色ID)">{{ 受保护(m.角色ID) ? '保护中' : '保护' }}</button>
              </span>
              <div v-if="正在改名角色 === m.角色ID" class="dj-inline dj-rename-row">
                <input v-model="新角色名输入" class="dj-input" placeholder="输入新真名（如：沈小满），将全账本同步并合并" @keyup.enter="确认改角色名(m.角色ID)" @keyup.esc="正在改名角色 = ''" />
                <button class="dj-btn" @click="确认改角色名(m.角色ID)">确认改名</button>
                <button class="dj-mini dj-mini-flat" @click="正在改名角色 = ''">取消</button>
              </div>
              <p class="dj-p">
                独立目标：{{ (m.独立目标 || []).join('；') || '—' }}
                <template v-if="生效后果(m).length">｜持久后果：{{ 生效后果(m).join('；') }}</template>
                <template v-else-if="(m.永久后果 || []).length">｜永久后果：{{ (m.永久后果 || []).join('；') }}</template>
                <template v-if="(m.承诺与债务 || []).length">｜债务：{{ (m.承诺与债务 || []).join('；') }}</template>
                <template v-if="(m.未竟计划 || []).length">｜未竟计划：{{ (m.未竟计划 || []).join('；') }}</template>
              </p>
              <div v-if="m.立场裂缝" class="dj-muted">
                <div class="dj-inline">
                  <span class="dj-tag warn">立场裂缝</span>
                  <div class="dj-ctl-dd">
                    <button class="dj-select dj-ctl-dd-btn" aria-haspopup="listbox" :aria-expanded="打开的下拉 === '裂' + m.角色ID" @click="切下拉('裂' + m.角色ID)" @keydown.esc="打开的下拉 = ''"><span class="dj-ctl-val">{{ m.立场裂缝.阶段 }}</span><span class="dj-ctl-caret" aria-hidden="true"></span></button>
                    <ul v-if="打开的下拉 === '裂' + m.角色ID" class="dj-ctl-list" role="listbox" aria-label="立场裂缝阶段">
                      <li v-for="st in 裂缝阶段列表" :key="st" role="option" tabindex="0" :aria-selected="st === m.立场裂缝.阶段" v-bind="下拉项(() => 改立场裂缝(m.角色ID, st))">{{ st }}</li>
                    </ul>
                  </div>
                  <button class="dj-mini" title="删除这条立场裂缝" @click="改立场裂缝(m.角色ID, null)">删</button>
                </div>
                <p class="dj-p dj-fold" :class="{ 'dj-folded': 裂缝可点(m.立场裂缝.阶段) }" v-bind="剧透交互(裂缝可点(m.立场裂缝.阶段), 裂缝折叠中(m.角色ID, m.立场裂缝.阶段), 裂缝键(m.角色ID))">
                  <template v-if="裂缝折叠中(m.角色ID, m.立场裂缝.阶段)">{{ 折叠文案('裂缝') }}</template>
                  <template v-else>表面：{{ m.立场裂缝.表面立场 || '—' }}｜掣肘：{{ m.立场裂缝.暗中掣肘 || '—' }}｜倒戈条件：{{ m.立场裂缝.倒戈条件 || '—' }}</template>
                </p>
              </div>
              <div v-for="r in m.当前关系 || []" :key="r.对方ID" class="dj-rel-line dj-muted">
                <span>与 {{ r.对方ID }}：{{ r.关系 }}<template v-if="r.未解矛盾">（矛盾未解：{{ r.未解矛盾 }}）</template></span>
                <button class="dj-mini dj-mini-flat" title="移除这条已作别/两讫的关系" @click="删关系(m.角色ID, r.对方ID)">删</button>
              </div>
            </div>
            <p v-if="!(账本.角色命运 || []).length" class="dj-empty">还没有人物记录。有人受伤、离开或死亡时会记在这里。</p>
          </div>

          <div class="dj-card is-fold" :class="{ open: 展开集.includes('两难') }">
            <div class="dj-card-h" v-bind="折头('两难')">两难困境<span class="k">身不由己的二选一</span></div>
            <div v-for="d in 账本.两难困境 || []" :key="d.名" class="dj-row">
              <b>{{ d.名 }}</b>
              <div class="dj-ctl-dd">
                <button class="dj-select dj-ctl-dd-btn" aria-haspopup="listbox" :aria-expanded="打开的下拉 === '难' + d.名" @click="切下拉('难' + d.名)" @keydown.esc="打开的下拉 = ''"><span class="dj-ctl-val">{{ d.状态 }}</span><span class="dj-ctl-caret" aria-hidden="true"></span></button>
                <ul v-if="打开的下拉 === '难' + d.名" class="dj-ctl-list" role="listbox" aria-label="两难状态">
                  <li v-for="st in 两难状态列表" :key="st" role="option" tabindex="0" :aria-selected="st === d.状态" v-bind="下拉项(() => 改两难状态(d.名, st))">{{ st }}</li>
                </ul>
              </div>
              <button class="dj-mini" @click="改两难状态(d.名, null)">删</button>
              <span v-if="d.当事人" class="dj-muted">当事人：{{ d.当事人 }}</span>
              <div class="dj-fold" :class="{ 'dj-folded': 两难可点(d.状态) }" v-bind="剧透交互(两难可点(d.状态), 两难折叠中(d.名, d.状态), 两难键(d.名))">
                <p v-if="两难折叠中(d.名, d.状态)" class="dj-p">{{ 折叠文案('两难') }}</p>
                <template v-else>
                  <p class="dj-p">逼迫：{{ d.逼迫来源 || '—' }}</p>
                  <p class="dj-muted">A：{{ d.选项A || '—' }} ｜ B：{{ d.选项B || '—' }}</p>
                </template>
              </div>
              <p v-if="d.结果" class="dj-muted">结果：{{ d.结果 }}</p>
            </div>
            <p v-if="!(账本.两难困境 || []).length" class="dj-empty">还没有两难困境。出现鱼与熊掌不可兼得的抉择时会记在这里。</p>
          </div>

          <div class="dj-card is-fold" :class="{ open: 展开集.includes('倒计时') }">
            <div class="dj-card-h" v-bind="折头('倒计时')">硬倒计时<span class="k">明钟进备忘，暗钟默认防剧透折叠</span></div>
            <div v-for="t in 账本.倒计时 || []" :key="t.名" class="dj-row">
              <b>{{ t.名 }}</b>
              <span class="dj-tag" :class="{ warn: t.可见性 === '暗钟' }">{{ t.可见性 }}</span>
              <div class="dj-ctl-dd">
                <button class="dj-select dj-ctl-dd-btn" aria-haspopup="listbox" :aria-expanded="打开的下拉 === '钟' + t.名" @click="切下拉('钟' + t.名)" @keydown.esc="打开的下拉 = ''"><span class="dj-ctl-val">{{ t.状态 }}</span><span class="dj-ctl-caret" aria-hidden="true"></span></button>
                <ul v-if="打开的下拉 === '钟' + t.名" class="dj-ctl-list" role="listbox" aria-label="倒计时状态">
                  <li v-for="st in 倒计时状态列表" :key="st" role="option" tabindex="0" :aria-selected="st === t.状态" v-bind="下拉项(() => 改倒计时状态(t.名, st))">{{ st }}</li>
                </ul>
              </div>
              <button class="dj-mini" @click="改倒计时状态(t.名, null)">删</button>
              <p class="dj-p dj-fold" :class="{ 'dj-folded': 暗钟可点(t.可见性, t.状态) }" v-bind="剧透交互(暗钟可点(t.可见性, t.状态), 暗钟折叠中(t.名, t.可见性, t.状态), 暗钟键(t.名))">
                <template v-if="暗钟折叠中(t.名, t.可见性, t.状态)">{{ 折叠文案('暗钟') }}</template>
                <template v-else>{{ 倒计时剩余文案(t.截止天, t.状态) }}｜归零后果：{{ t.归零后果 }}</template>
              </p>
            </div>
            <p v-if="!(账本.倒计时 || []).length" class="dj-empty">还没有硬倒计时。出现明确时间死线时会由代码按世界天数精确倒数。</p>
          </div>

          <div class="dj-card is-fold" :class="{ open: 展开集.includes('三账') }">
            <div class="dj-card-h" v-bind="折头('三账')">误解 · 因果债 · 秘密暴露<span class="k">内生张力三账</span></div>
            <template v-for="sec in 三账分节配置" :key="sec.title">
              <template v-if="sec.items.length">
                <p class="dj-muted"><b>{{ sec.title }}</b></p>
                <div v-for="item in sec.items" :key="item.key" class="dj-row">
                  <b>{{ item.heading }}</b>
                  <span v-for="badge in item.badges ?? []" :key="badge.text" class="dj-tag" :class="{ warn: badge.warn }">{{ badge.text }}</span>
                  <span v-for="mText in item.mutedTags ?? []" :key="mText" class="dj-muted">{{ mText }}</span>
                  <div class="dj-ctl-dd">
                    <button class="dj-select dj-ctl-dd-btn" aria-haspopup="listbox" :aria-expanded="打开的下拉 === item.ddKey" @click="切下拉(item.ddKey)" @keydown.esc="打开的下拉 = ''"><span class="dj-ctl-val">{{ item.value }}</span><span class="dj-ctl-caret" aria-hidden="true"></span></button>
                    <ul v-if="打开的下拉 === item.ddKey" class="dj-ctl-list" role="listbox" :aria-label="item.label">
                      <li v-for="st in item.options" :key="st" role="option" tabindex="0" :aria-selected="st === item.value" v-bind="下拉项(() => item.onSelect(st))">{{ st }}</li>
                    </ul>
                  </div>
                  <button class="dj-mini" @click="item.onDelete()">删</button>
                  <p v-for="(line, idx) in item.lines" :key="idx" :class="line.muted ? 'dj-muted' : 'dj-p'">{{ line.text }}</p>
                  <p v-if="item.fold" class="dj-muted dj-fold" :class="{ 'dj-folded': item.fold.clickable }" v-bind="剧透交互(item.fold.clickable, item.fold.folded, item.fold.key)">
                    <template v-if="item.fold.folded">{{ 折叠文案(item.fold.kind) }}</template>
                    <template v-else>{{ item.fold.revealed }}</template>
                  </p>
                </div>
              </template>
            </template>
            <p v-if="三账为空" class="dj-empty">还没有误解、因果债、秘密暴露、诱惑交易或退路变局记录。</p>
          </div>

          <div class="dj-card is-fold" :class="{ open: 展开集.includes('记忆审计') }">
            <div class="dj-card-h" v-bind="折头('记忆审计')">记忆审计<span class="k">最近一轮读了哪些 AM</span></div>
            <template v-if="账本.记忆审计">
              <p class="dj-p">
                请求 {{ 账本.记忆审计.请求条数 }} 条 · 完整读到 {{ 账本.记忆审计.读到条数 }} 条 · 索引 {{ 账本.记忆审计.索引条数 }} 条 ·
                纪要 {{ 账本.记忆审计.纪要字数 }} 字
                <span v-if="账本.记忆审计.来源" class="dj-tag">来源 {{ 账本.记忆审计.来源 }}</span>
                <span v-if="账本.记忆审计.召回模式" class="dj-tag">{{ 账本.记忆审计.召回模式 }}</span>
                <span v-if="(账本.记忆审计.预调档条数 ?? 0) > 0" class="dj-tag">预调档 {{ 账本.记忆审计.预调档条数 }} 条</span>
                <span v-if="(账本.记忆审计.决策精排命中 ?? 0) > 0" class="dj-tag">精排命中 {{ 账本.记忆审计.决策精排命中 }} 条</span>
              </p>
              <p class="dj-muted">主 AI 本轮召回：{{ (账本.记忆审计.主AI召回 || []).join('、') || '读不到（记忆插件未装或格式变了；前情会全部附原文）' }}</p>
              <p v-if="账本.记忆审计.缺失.length" class="dj-err-line">
                <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg>
                <span>证据缺失：{{ 账本.记忆审计.缺失.join('、') }}（依赖它们的关键回收降级为待核，不冒充已兑现）</span>
              </p>
              <p v-if="账本.记忆审计.歧义.length" class="dj-err-line">
                <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg>
                <span>引用歧义：{{ 账本.记忆审计.歧义.join('、') }}（同一条 AM 命中多条纪要，已把每一条完整正文都发给导演）</span>
              </p>
              <p v-if="账本.记忆审计.索引外.length" class="dj-muted">索引外申请：{{ 账本.记忆审计.索引外.join('、') }}（当前 250 条索引里没有，按账本登记直接调档）</p>
              <p v-if="账本.记忆审计.失败原因" class="dj-err-line">
                <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg>
                <span>记忆读取失败：{{ 账本.记忆审计.失败原因 }}（账本与待读队列已保留，未删条目）</span>
              </p>
              <p v-if="(账本.待读队列 || []).length" class="dj-muted">待读队列 {{ 账本.待读队列.length }} 条：{{ 账本.待读队列.map(t => t.记忆引用).join('、') }}（下一轮完整读取）</p>
            </template>
            <p v-else class="dj-empty">还没有读取记录（下一轮编排后出现）</p>
          </div>

          <div class="dj-card is-fold" :class="{ open: 展开集.includes('备份') }">
            <div class="dj-card-h" v-bind="折头('备份')">账本备份<span class="k">导出 / 导入当前聊天账本与书纲</span></div>
            <div class="dj-actions">
              <button class="dj-btn" @click="导出账本">复制账本 JSON</button>
              <button class="dj-btn" @click="切展开('导入账本')">{{ 展开集.includes('导入账本') ? '收起导入' : '导入账本 JSON' }}</button>
            </div>
            <div v-if="展开集.includes('导入账本')" class="dj-desk-form">
              <textarea v-model="导入文本" class="dj-input" rows="4" placeholder="粘贴导出的剧情导演账本 JSON…"></textarea>
              <div class="dj-inline">
                <button v-if="!待确认导入" class="dj-btn danger" @click="待确认导入 = true">覆盖当前聊天账本</button>
                <template v-else>
                  <button class="dj-btn danger" @click="执行导入账本">确认覆盖</button>
                  <button class="dj-mini" @click="待确认导入 = false">取消</button>
                </template>
                <button class="dj-mini" @click="导入文本 = ''; 待确认导入 = false">清空输入</button>
              </div>
              <p class="dj-hint">导入会覆盖当前聊天的账本并立即落盘与同步备忘，不影响你的全局接口配置。</p>
            </div>
          </div>

          <!-- 终局操作(规格 B1/B2 第二段): 与结算卡同页(语义自洽)。「清空账本」保持在原处不移动(DOM 契约优先) -->
          <div class="dj-card dj-final-ops">
            <div class="dj-card-h">终局操作</div>
            <p class="dj-hint">不依赖主角死亡也能走到结局：先编排一幕<b>收束幕</b>（回收剩余伏笔、收束主线），演完后由你确认落幕。</p>
            <div v-if="!剧终 && !账本.收官请求 && !待确认结算" class="dj-actions">
              <button class="dj-btn danger" @click="待确认结算 = true">做全书结算</button>
            </div>
            <div v-if="待确认结算 && !剧终 && !账本.收官请求" class="dj-confirm">
              <p class="dj-err-line">
                <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg>
                <span>确认「做全书结算」？将编排一幕<b>收束幕</b>（回收剩余伏笔、收束主线），演完后由你确认落幕；剧终后自动路径停摆（可「清除已剧终」恢复）。</span>
              </p>
              <div class="dj-actions">
                <button class="dj-btn danger" @click="做全书结算">确认收官（编排收束幕）</button>
                <button class="dj-btn" @click="待确认结算 = false">取消</button>
              </div>
            </div>
            <div v-if="账本.收官请求 && !剧终" class="dj-adjust">
              <div class="dj-adjust-h">收官进行中：下一道指令已编排为收束幕，主 AI 演完这一幕后由你拍板。</div>
              <div v-if="!待确认落幕" class="dj-actions">
                <button class="dj-btn danger" @click="待确认落幕 = true">确认剧终</button>
              </div>
              <div v-else class="dj-confirm">
                <p class="dj-err-line">
                  <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg>
                  <span>确认落幕？剧终后自动路径整体停摆（不调引擎、不注入），可到「本幕」页「清除已剧终」恢复游玩。</span>
                </p>
                <div class="dj-actions">
                  <button class="dj-btn danger" @click="确认剧终">确认剧终</button>
                  <button class="dj-btn" @click="待确认落幕 = false">取消</button>
                </div>
              </div>
            </div>
            <p v-if="剧终" class="dj-ok-line">
              <svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
              <span>已剧终：自动路径停摆。想继续游玩请到「本幕」页点「清除已剧终」（会一并清掉收官请求与结算快照）。</span>
            </p>
          </div>
        </section>

        <section v-else-if="当前页 === '日志'" class="dj-sec dj-sec-logs">
          <div class="dj-card dj-span-all">
            <div class="dj-card-h">数据<span class="k">· 伏笔回收、张力起伏、指令执行</span></div>
            <div class="dj-metrics">
              <!-- 队列口径，不用章节统计求和；直接取 判据.明细 -->
              <span class="dj-metric">
                <b :class="{ 'dj-bad': 指标.伏笔回收率异常 }">{{ 回收率文本 }}</b>伏笔回收率
                <em v-if="指标.伏笔回收率异常">数据异常：累计了结 {{ 指标.明细.累计了结 }} &gt; 累计埋设 {{ 指标.明细.累计埋设 }}（见日志）</em>
                <em v-else>已了结 {{ 指标.明细.累计了结 }}/{{ 指标.明细.累计埋设 }}</em>
              </span>
              <span class="dj-metric"><b>{{ 张力文本(指标.张力峰) }}/{{ 张力文本(指标.张力谷) }}</b>张力峰/谷<em>本章起伏 {{ 章起伏 }}</em></span>
              <span class="dj-metric"><b>{{ 指标.冲突推进数 }}</b>冲突推进<em>已结算 {{ 指标.明细.已结算章数 }} 章</em></span>
              <span class="dj-metric"><b>{{ 指标.受挫次数 }}</b>受挫次数</span>
              <span v-if="未付代价 > 0" class="dj-metric dj-bad"><b>{{ 未付代价 }}</b>世界欠账<em>义务被撤下、代价待补演</em></span>
              <span class="dj-metric"><b>{{ 执行率计数(指标.明细) }}</b>核验<em>施压 {{ 指标.明细.核验总 }}<template v-if="指标.明细.核验未执行"> · 漏写 {{ 指标.明细.核验未执行 }}</template><template v-if="指标.明细.核验世界事实总"> · 世界事实 {{ 指标.明细.核验世界事实兑现 }}/{{ 指标.明细.核验世界事实总 }}</template><template v-if="指标.明细.核验矛盾轮"> · 矛盾 {{ 指标.明细.核验矛盾轮 }}</template></em></span>
            </div>
            <div class="dj-spark">
              <i v-for="(v, i) in 指标.张力波形" :key="i" :style="{ height: Math.max(3, Math.round(v * 2.4)) + 'px' }" :title="`张力 ${v}/10`"></i>
              <span v-if="!指标.张力波形.length" class="dj-empty"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h.01" /></svg>尚无张力历史（推进一轮后出现）</span>
            </div>
          </div>

          <div class="dj-card is-fold" :class="{ open: 展开集.includes('引擎调用') }">
            <div class="dj-card-h" v-bind="折头('引擎调用')">最近一次引擎调用<button class="dj-mini" @click.stop="复制报错">复制报错发给助手</button></div>
            <p v-if="!debug" class="dj-empty"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h.01" /></svg>暂无记录</p>
            <template v-else>
              <p class="dj-muted">模型：{{ debug.model || '—' }}｜楼层：#{{ (debug.replyIds || []).join(', #') }}</p>
              <p v-for="(n, i) in debug.备注" :key="i" class="dj-muted">· {{ n }}</p>
              <template v-for="blk in 引擎调试披露块" :key="blk.key">
                <button class="dj-ctl-disc" :aria-expanded="展开集.includes(blk.key)" @click="切展开(blk.key)"><span class="dj-ctl-caret" aria-hidden="true"></span>{{ blk.label }}<span class="dj-ctl-n">{{ 展开集.includes(blk.key) ? '收起' : '展开' }}</span></button>
                <div class="dj-ctl-disc-body" :class="{ open: 展开集.includes(blk.key) }"><pre class="dj-pre" :class="{ 'dj-err': blk.err }">{{ blk.text }}</pre></div>
              </template>
              <template v-if="debug.尝试 && debug.尝试.length > 1">
                <button class="dj-ctl-disc" :aria-expanded="展开集.includes('每次尝试')" @click="切展开('每次尝试')"><span class="dj-ctl-caret" aria-hidden="true"></span>每次尝试（{{ debug.尝试.length }} 次）<span class="dj-ctl-n">{{ 展开集.includes('每次尝试') ? '收起' : '展开' }}</span></button>
                <div class="dj-ctl-disc-body" :class="{ open: 展开集.includes('每次尝试') }">
                  <template v-for="项 in debug.尝试" :key="项.次">
                    <p class="dj-muted">第 {{ 项.次 }} 次 · {{ 项.错误 ? '失败：' + 项.错误 : '通过' }}</p>
                    <pre class="dj-pre" :class="{ 'dj-err': !!项.错误 }">{{ 项.原文 || '（这次没拿到输出）' }}</pre>
                  </template>
                </div>
              </template>
            </template>
          </div>
          <div class="dj-card is-fold" :class="{ open: 展开集.includes('控制台') }">
            <div class="dj-card-h" v-bind="折头('控制台')">控制台<button class="dj-mini" @click.stop="consoleStore.clear()">清空</button></div>
            <pre class="dj-pre dj-console">{{ 控制台文本 }}</pre>
          </div>
        </section>

        <section v-else class="dj-sec dj-sec-settings">
          <div class="dj-card">
            <div class="dj-card-h">剧情走向</div>
            <div class="dj-ctl-field">
              <span class="dj-ctl-lab">强度档位<span class="dj-ctl-readout">{{ 设置.导演.强度档位 }} 档 · {{ 档位标准[设置.导演.强度档位] }}</span></span>
              <input class="dj-ctl-range" type="range" min="1" max="4" step="1" v-model.number="设置.导演.强度档位" :style="{ '--fill': ((设置.导演.强度档位 - 1) / 3 * 100).toFixed(1) + '%' }" aria-label="戏剧强度档位" />
              <span class="dj-ctl-ticks" aria-hidden="true"><b>1</b><b>2</b><b>3</b><b>4</b></span>
            </div>
            <p class="dj-hint">可以死或离开：<b>{{ 命运规则.谁可以死或离开 }}</b>；{{ 命运规则.取消保送 ? '不保送胜利（连败不会自动让你赢）' : '同一冲突连败两次后第三次让你赢' }}。保护名单里的人任何档位都不会死、不会走。</p>

            <div class="dj-ctl-field">
              <span class="dj-ctl-lab">故事类型<span class="dj-ctl-readout">{{ 类型说明(设置.导演.类型) }}</span></span>
              <div class="dj-ctl-dd">
                <button class="dj-select dj-ctl-dd-btn" aria-haspopup="listbox" :aria-expanded="打开的下拉 === '类型'" @click="切下拉('类型')" @keydown.esc="打开的下拉 = ''"><span class="dj-ctl-val">{{ 设置.导演.类型 }}</span><span class="dj-ctl-caret" aria-hidden="true"></span></button>
                <ul v-if="打开的下拉 === '类型'" class="dj-ctl-list" role="listbox" aria-label="故事类型">
                  <li v-for="项 in 类型列表" :key="项" role="option" tabindex="0" :aria-selected="项 === 设置.导演.类型" v-bind="下拉项(() => { 设置.导演.类型 = 项 })">
                    <b class="dj-ctl-dd-name">{{ 项 }}</b>
                    <span v-if="项 !== '不限'" class="dj-ctl-dd-sub">{{ 类型说明(项) }}</span>
                  </li>
                </ul>
              </div>
              <p class="dj-hint">选一个 = 告诉导演「这部剧是哪一类的」：他就知道每一幕该往哪个方向编，也才有理由<b>砍掉</b>不属于这类故事的戏（这才是对付"杂兵一堆"的那一刀）。默认「不限」什么都不告诉导演，和没这个设置一样 —— 看不清算哪类就别选。</p>
            </div>

            <template v-for="名单 in 名单配置" :key="名单.标题">
              <div class="dj-sub-h">{{ 名单.标题 }}</div>
              <div v-for="(r, i) in 名单.列表" :key="i" class="dj-row"><span class="dj-p">{{ r }}</span><button class="dj-mini" @click="名单.列表.splice(i, 1)">删</button></div>
              <div class="dj-inline"><input v-model="名单.草稿.value" :placeholder="名单.占位" class="dj-input" @keyup.enter="名单.添加" /><button class="dj-btn" @click="名单.添加">添加</button></div>
              <p v-if="!(名单.列表 || []).length" class="dj-empty">{{ 名单.空文案 }}</p>
            </template>
            <p class="dj-hint">红线是写给 AI 的文字约束；保护名单由代码把关，名单里的人不会被写成死亡、离开、失踪，也不会被加上永久后果。名字要和账本「角色命运册」里写的一致；单字名（如"岚"）只认完全一致的写法。也可以在账本页的人物卡上直接点「保护」。</p>
          </div>

          <div class="dj-card" :class="{ 'dj-master-off': !设置.启用导演 }">
            <div class="dj-card-h">总开关<span class="k">· 一键停用导演</span></div>
            <label class="dj-check"><input type="checkbox" v-model="设置.启用导演" :aria-checked="!!设置.启用导演" role="switch" @change="切换总开关" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>{{ 设置.启用导演 ? '导演已启用' : '导演已停用（不调引擎、不注入）' }}</label>
            <p class="dj-hint">关掉 = 不调引擎、不注入指令，并清掉世界书里的「编剧备忘」。重新启用时按「注入编剧备忘」设置写回。</p>
            <button class="dj-ctl-disc" :aria-expanded="展开集.includes('三开关')" @click="切展开('三开关')"><span class="dj-ctl-caret" aria-hidden="true"></span>和另外两个开关的区别<span class="dj-ctl-n">{{ 展开集.includes('三开关') ? '收起' : '展开' }}</span></button>
            <div class="dj-ctl-disc-body" :class="{ open: 展开集.includes('三开关') }"><p class="dj-hint">三个开关的关系：<b>总开关</b>（本项）管住插件的全部副作用；<b>自动接管</b>只停"自动推进"（你手点「重新推进」仍可跑）；<b>注入「编剧备忘」到世界书</b>只管那个常驻条目。想完全停用：<b>关总开关即可</b>（会自动清掉世界书备忘）。</p></div>
            <p v-if="!设置.启用导演" class="dj-err-line"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg><span>已停用：引擎不会被调用、本幕指令不会注入、世界书备忘已清理。已有账本保留，随时可再打开。</span></p>
          </div>

          <div class="dj-card is-fold" :class="{ open: 展开集.includes('接口') }">
            <div role="button" tabindex="0" :aria-expanded="展开集.includes('接口')" @click="切展开('接口')" @keydown.enter.prevent="切展开('接口')" @keydown.space.prevent="切展开('接口')" class="dj-card-h">接口<span class="k">任何 OpenAI 兼容服务</span></div>
            <div class="dj-ctl-field">
              <span class="dj-ctl-lab">接口预设<span class="dj-ctl-readout">{{ 预设名列表.length ? `${预设名列表.length} 套已存` : '暂无预设' }}</span></span>
              <div class="dj-inline">
                <div class="dj-ctl-dd">
                  <button class="dj-select dj-ctl-dd-btn" aria-haspopup="listbox" :aria-expanded="打开的下拉 === '接口预设'" @click="切下拉('接口预设')" @keydown.esc="打开的下拉 = ''"><span class="dj-ctl-val">{{ 选中预设 || '（选择预设切换）' }}</span><span class="dj-ctl-caret" aria-hidden="true"></span></button>
                  <ul v-if="打开的下拉 === '接口预设'" class="dj-ctl-list" role="listbox" aria-label="接口预设列表">
                    <li v-for="名 in 预设名列表" :key="名" role="option" tabindex="0" :aria-selected="名 === 选中预设" v-bind="下拉项(() => 套用接口预设(名))">{{ 名 }}</li>
                    <li v-if="!预设名列表.length" class="dj-muted">在下方输入预设名并点「保存预设」</li>
                  </ul>
                </div>
                <button v-if="选中预设 && 设置.接口预设?.[选中预设] && 待删预设 !== 选中预设" class="dj-mini" @click="待删预设 = 选中预设">删预设</button>
                <template v-else-if="选中预设 && 待删预设 === 选中预设">
                  <button class="dj-mini danger" @click="删除接口预设(选中预设)">确认删</button>
                  <button class="dj-mini" @click="待删预设 = ''">取消</button>
                </template>
              </div>
              <div class="dj-inline"><input v-model="新预设名" class="dj-input" placeholder="预设名，如：DeepSeek / Claude 中转" @keyup.enter="保存接口预设" /><button class="dj-btn" @click="保存接口预设">保存预设</button></div>
            </div>
            <label class="dj-field">地址<input v-model="设置.接口.地址" placeholder="https://... (末尾自动补 /v1)" /></label>
            <label class="dj-field">密钥<input v-model="设置.接口.密钥" type="password" /></label>
            <div class="dj-ctl-field">
              <span class="dj-ctl-lab">模型</span>
              <div class="dj-ctl-dd">
                <button class="dj-select dj-ctl-dd-btn" aria-haspopup="listbox" :aria-expanded="打开的下拉 === '模型'" @click="切下拉('模型')" @keydown.esc="打开的下拉 = ''"><span class="dj-ctl-val">{{ 设置.接口.模型 || '（未选）' }}</span><span class="dj-ctl-caret" aria-hidden="true"></span></button>
                <ul v-if="打开的下拉 === '模型'" class="dj-ctl-list" role="listbox" aria-label="模型列表">
                  <li v-for="m in 设置.接口.模型列表" :key="m" role="option" tabindex="0" :aria-selected="m === 设置.接口.模型" v-bind="下拉项(() => (设置.接口.模型 = m))">{{ m }}</li>
                  <li v-if="!(设置.接口.模型列表 || []).length" class="dj-muted">还没有模型列表：点「拉取模型」</li>
                </ul>
              </div>
              <input v-model="设置.接口.模型" class="dj-input" placeholder="也可直接手填模型名" />
            </div>
            <div class="dj-inline">
              <button class="dj-btn" :disabled="拉取中" @click="拉取模型">{{ 拉取中 ? '拉取中…' : '获取模型列表' }}</button>
              <button class="dj-btn" :disabled="测试中" @click="点击测试连接">{{ 测试中 ? '测试中…' : '测试连接' }}</button>
              <label v-for="nf in 主接口数字输入配置" :key="nf.key" class="dj-field inline">{{ nf.label }}<input v-model.number="设置.接口[nf.key]" type="number" :step="nf.step" /></label>
              <label class="dj-field inline">对账温度<input v-model.number="设置.接口.对账温度" type="number" step="0.1" /></label>
              <label class="dj-check"><input type="checkbox" v-model="设置.接口.流式" :aria-checked="!!设置.接口.流式" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>流式</label>
              <label class="dj-check"><input type="checkbox" v-model="设置.接口.直连" :aria-checked="!!设置.接口.直连" role="switch" @change="切直连" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>直连</label>
            </div>
            <p class="dj-muted">直连 = 导演自己向接口发请求，不经过酒馆转发：预设、世界书、别的扩展都改不到请求体，也能绕开酒馆自己的超时。<template v-if="设置.接口.直连">接口不允许浏览器跨域时会临时改走转发一次，并提示你。</template><template v-else>现在走酒馆转发。</template></p>
            <p v-if="设置.接口.直连 && 直连是否已降级()" class="dj-err-line"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg><span>直连刚失败过，这一页里已改走酒馆转发。改好地址/跨域后，把「直连」关掉再打开即可重试。</span></p>
            <p v-if="!接口诊断.可用" class="dj-err-line"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg><span>{{ 接口诊断.提示 }}</span></p>
            <p v-else class="dj-ok-line"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg><span>接口配置齐备（建议点「测试连接」实测一次）</span></p>
            <template v-if="测试结果">
              <p :class="测试结果.可用 ? 'dj-ok-line' : 'dj-err-line'">
                <svg v-if="测试结果.可用" class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
                <svg v-else class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg>
                <span>[{{ 测试结果.类别 }}] {{ 测试结果.提示 }}</span>
              </p>
              <button class="dj-ctl-disc" :aria-expanded="展开集.includes('探测明细')" @click="切展开('探测明细')"><span class="dj-ctl-caret" aria-hidden="true"></span>探测明细<span class="dj-ctl-n">{{ (测试结果.探测 || []).length }} 步 · {{ 展开集.includes('探测明细') ? '收起' : '展开' }}</span></button>
              <div class="dj-ctl-disc-body" :class="{ open: 展开集.includes('探测明细') }"><pre class="dj-pre">{{ (测试结果.探测 || []).join('\n') }}</pre></div>
            </template>
            <p class="dj-hint">最大输出Token：推理模型需要较大值（回退值 ≥16384）。实测你的端点接受 60000，不要调到 4096 —— 思维链会把小预算吃光、正文返空。常规记账/对账轮用「对账温度」（默认 0.2），写书纲/开新章自动切到「创作温度」（默认 0.8）。</p>
          </div>

          <div class="dj-card is-fold" :class="{ open: 展开集.includes('基础') }">
            <div class="dj-card-h" v-bind="折头('基础')">基础<span class="k">自动接管 · 更新频率 · 提示条档位</span></div>
            <label class="dj-check"><input type="checkbox" v-model="设置.导演.自动接管" :aria-checked="!!设置.导演.自动接管" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>自动接管(生成前注入本幕指令)</label>
            <label class="dj-check"><input type="checkbox" v-model="设置.导演.平静模式" :aria-checked="!!设置.导演.平静模式" role="switch" @change="切换平静模式" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>平静模式(只记账，不下令)</label>
            <p class="dj-hint">开着的时候：每轮照常读正文、记章回/伏笔/张力，但<b>不给正文 AI 下任何指令</b> —— 没有节拍、没有"本幕已确定"、不催伏笔，这一段想怎么演就怎么演。世界书里仍保留「编剧备忘」（谁死了、谁走了、什么不能反悔），防的是把死人说活。<b>章号会停住不推进</b>，所以伏笔的"最迟章"不会因为你过日子而过期。关掉之后从原处接着编排。</p>
            <p class="dj-hint dj-hint-warn">和「自动接管」不是一回事：关掉自动接管是<b>完全撒手</b>（不跑引擎、什么都不注）；平静模式是<b>还在记账，只是不发话</b>。</p>
            <div class="dj-inline">
              <label class="dj-check"><input type="checkbox" v-model="设置.导演.事前校准" :aria-checked="!!设置.导演.事前校准" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>事前轻量校准（发送前微调）</label>
              <label v-if="设置.导演.事前校准" class="dj-field inline">超时ms<input v-model.number="设置.导演.事前校准超时毫秒" type="number" step="1000" /></label>
            </div>
            <p class="dj-hint">默认关闭。开启后，每次发送消息前先用 ~1.5k token 极速对照你刚发的这一句（优先复用「内置记忆独立接口」快模型，无突变直接 PASS 放行；仅在亮底牌/转场/撞车时临时追加 1~2 句即时校准进 depth 0，不改账本、不碰输入框，与 ACU 兼容）。等待期间点击酒馆红色停止键可直接中止发送、不做任何操作；接口超时或报错则自动放行原指令。</p>
            <div class="dj-ctl-field">
              <span class="dj-ctl-lab">提示条</span>
              <div class="dj-ctl-dd">
                <button class="dj-select dj-ctl-dd-btn" aria-haspopup="listbox" :aria-expanded="打开的下拉 === '提示条'" @click="切下拉('提示条')" @keydown.esc="打开的下拉 = ''"><span class="dj-ctl-val">{{ 设置.导演.提示条 }}</span><span class="dj-ctl-caret" aria-hidden="true"></span></button>
                <ul v-if="打开的下拉 === '提示条'" class="dj-ctl-list" role="listbox" aria-label="提示条档位">
                  <li v-for="档 in 提示档列表" :key="档" role="option" tabindex="0" :aria-selected="档 === 设置.导演.提示条" @click="选下拉(() => { 设置.导演.提示条 = 档; 设提示档位(档); })" @keydown.enter.prevent="选下拉(() => { 设置.导演.提示条 = 档; 设提示档位(档); })" @keydown.space.prevent="选下拉(() => { 设置.导演.提示条 = 档; 设提示档位(档); })" @keydown.down.prevent="移到相邻项($event, 1)" @keydown.up.prevent="移到相邻项($event, -1)">{{ 档 }}</li>
                </ul>
              </div>
            </div>
            <p class="dj-hint">全量=显示全部提示条与更新弹条；精简=仅报错弹出提示条，其余状态改在悬浮球显示；无=不弹任何提示条与更新弹条。事件用提示条、状态用悬浮球：<b>球仍会显示 编排中/出错/离线/剧终</b>。</p>
            <label class="dj-check"><input type="checkbox" v-model="设置.导演.防剧透伏笔" :aria-checked="!!设置.导演.防剧透伏笔" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>防剧透 · 折叠未引爆伏笔</label>
            <label class="dj-check"><input type="checkbox" v-model="设置.导演.防剧透章回" :aria-checked="!!设置.导演.防剧透章回" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>防剧透 · 折叠章回计划</label>
            <p class="dj-hint">两项各自独立；折叠只发生在面板显示层（账本与发给引擎的内容一条不少）。<b>点被折叠的那一行可临时揭示</b>，再点收回；切页签/刷新即全部收回，不写盘。</p>
            <label class="dj-check"><input type="checkbox" v-model="设置.导演.注入世界书条目" :aria-checked="!!设置.导演.注入世界书条目" role="switch" @change="同步编剧备忘开关" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>注入「编剧备忘」到世界书</label>
            <p class="dj-hint">优先写角色卡主世界书；主世界书不可读（链接悬空/未安装）时自动回退聊天世界书（必要时新建专属聊天世界书），实际落点见日志页（那里会写明"已回退到 X"）。</p>
            <label class="dj-field inline">推进间隔(每 N 条回复推进一次)<input v-model.number="设置.导演.更新频率" type="number" min="1" /></label>
            <p class="dj-hint">调大 = 剧情推进变慢(更省 token、一章演更多层); 调小 = 推进更快、节奏更紧。这是节奏总旋钮, 不只是性能项。</p>
            <label class="dj-field inline">读取最近回复数<input v-model.number="设置.导演.读取最近回复数" type="number" min="1" /></label>
            <div class="dj-adv">
              <button class="dj-ctl-disc" :aria-expanded="展开集.includes('高级')" @click="切展开('高级')"><span class="dj-ctl-caret" aria-hidden="true"></span>高级（节奏、快照、同人偏离度）<span class="dj-ctl-n">{{ 展开集.includes('高级') ? '收起' : '展开' }}</span></button>
              <div class="dj-ctl-disc-body" :class="{ open: 展开集.includes('高级') }">
                <label v-for="af in 高级导演数字配置" :key="af.key" class="dj-field inline">{{ af.label }}<input v-model.number="设置.导演[af.key]" type="number" :min="af.min" :max="af.max" /></label>
                <p class="dj-hint">快照保留份数 = 删楼时账本可回退的楼层数（默认 30；每份约几 KB~十几 KB，调大聊天文件变大）。</p>
                <label class="dj-check"><input type="checkbox" v-model="设置.导演.结构规则优先" :aria-checked="!!设置.导演.结构规则优先" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>结构规则优先（关掉 = 全听导演的节拍）</label>
                <p class="dj-hint">结构规则优先：开着时，连续高/低张力、高潮后代价、契诃夫之枪、收束调度这四条<span class="dj-em">照常生效</span>；代码改节拍时会写明「导演原拟 X → 改成 Y，因为 Z」，你的原意不会消失。关掉它则完全按导演给的节拍走（老行为）。</p>
                <p class="dj-hint">接管轮数：前 N-1 轮只记账不出指令（默认 4）。张力阈值：连续 N 幕高张力强制喘息幕 / 连续 N 幕低张力安排「山雨欲来」（默认各 3）。</p>
                <div class="dj-ctl-field">
                  <span class="dj-ctl-lab">同人偏离度<span class="dj-ctl-readout">{{ 设置.导演.偏离度 }}</span></span>
                  <div class="dj-ctl-dd">
                    <button class="dj-select dj-ctl-dd-btn" aria-haspopup="listbox" :aria-expanded="打开的下拉 === '偏离度'" @click="切下拉('偏离度')" @keydown.esc="打开的下拉 = ''"><span class="dj-ctl-val">{{ 设置.导演.偏离度 }}</span><span class="dj-ctl-caret" aria-hidden="true"></span></button>
                    <ul v-if="打开的下拉 === '偏离度'" class="dj-ctl-list" role="listbox" aria-label="同人偏离度">
                      <li v-for="档 in 偏离度列表" :key="档" role="option" tabindex="0" :aria-selected="档 === 设置.导演.偏离度" v-bind="下拉项(() => { 设置.导演.偏离度 = 档; })">{{ 档 }}</li>
                    </ul>
                  </div>
                </div>
                <p class="dj-hint">仅对同人卡生效：引擎会读世界书里的剧情索引（<code>[编码] 时间｜概括</code>）当原著时间线。<b>关闭</b>不注入任何原著约束（原创卡用）；<b>严格贴合</b>节点按序发生、主角只能改过程；<b>允许偏离</b>主线按序、支线随主角行动改写；<b>自由演绎</b>索引只作背景。</p>
              </div>
            </div>
          </div>

          <div class="dj-card is-fold" :class="{ open: 展开集.includes('导演记忆') }">
            <div class="dj-card-h" v-bind="折头('导演记忆')">导演记忆<span class="k">支持无 ACU 独立运行</span></div>
            <div class="dj-ctl-field">
              <span class="dj-ctl-lab">记忆来源<span class="dj-ctl-readout">{{ 设置.导演.记忆来源 }}</span></span>
              <div class="dj-ctl-dd">
                <button class="dj-select dj-ctl-dd-btn" aria-haspopup="listbox" :aria-expanded="打开的下拉 === '记忆来源'" @click="切下拉('记忆来源')" @keydown.esc="打开的下拉 = ''"><span class="dj-ctl-val">{{ 设置.导演.记忆来源 }}</span><span class="dj-ctl-caret" aria-hidden="true"></span></button>
                <ul v-if="打开的下拉 === '记忆来源'" class="dj-ctl-list" role="listbox" aria-label="记忆来源">
                  <li v-for="源 in 记忆来源列表" :key="源" role="option" tabindex="0" :aria-selected="源 === 设置.导演.记忆来源" v-bind="下拉项(() => { 设置.导演.记忆来源 = 源; })">{{ 源 }}</li>
                </ul>
              </div>
            </div>
            <p class="dj-hint"><b>自动（默认）</b>：检测到 ACU 纪要时直接复用；未装 ACU 时自动启用导演内置记忆（DM0001）。<b>内置记忆</b>：强制只用导演专用编剧记忆（只给导演看、绝不写进主 AI 世界书、删楼自动回滚）。<b>关闭</b>：纯靠账本与最近正文，证据守卫自动放宽为「楼层+摘要」不卡死。</p>
            <p class="dj-muted">当前聊天已归档 <b>{{ (账本.内置记忆 || []).length }}</b> 条导演内置记忆<template v-if="账本.记忆审计?.来源"> · 上轮实际记忆源：<b>{{ 账本.记忆审计.来源 }}</b></template></p>
            <p v-if="记忆状态.连续失败次数 > 0" class="dj-err-line"><span>内置记忆后台压缩已连续失败 {{ 记忆状态.连续失败次数 }} 次{{ 记忆状态.冷却至 > Date.now() ? '（已进入冷却，暂不空打）' : '' }}：{{ 记忆状态.最近失败原因 || '请检查记忆模型配置' }}</span><button class="dj-btn dj-mini" @click="重置记忆熔断">重置重试</button></p>
            <template v-if="设置.导演.记忆来源 === '自动' || 设置.导演.记忆来源 === '内置记忆' || 设置.导演.事前校准">
              <label class="dj-field inline">出窗压缩批大小（每 N 条出窗回复压 1 条）<input v-model.number="设置.导演.记忆压缩批大小" type="number" min="1" max="6" /></label>
              <p class="dj-hint">最新几层由导演直读原文；旧楼层滚出直读窗口并攒够 N 条后，后台异步压成 ~200~380 字编剧事实卡（单层 1,500 字以上建议设 1，记忆本体全量保留、按需调档）。</p>
              <div class="dj-inline">
                <label class="dj-field inline">补压起始楼层<input v-model.number="补压起始层" type="number" min="0" /></label>
                <label class="dj-field inline">结束楼层<input v-model.number="补压结束层" type="number" min="0" /></label>
                <label class="dj-field inline">并发数<input v-model.number="补压并发数" type="number" min="1" max="6" /></label>
                <button class="dj-btn dj-mini" :disabled="补压中" @click="快捷填补压区间('最新')">填到最新楼</button>
                <button class="dj-btn dj-mini" :disabled="补压中" @click="快捷填补压区间('窗口前')">填到窗口前</button>
              </div>
              <div class="dj-inline">
                <label class="dj-check"><input type="checkbox" v-model="补压覆盖已有" :aria-checked="!!补压覆盖已有" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>覆盖区间内已有记忆</label>
                <button class="dj-btn" :disabled="补压中 || !记忆接口诊断.可用" @click="点击开始补压">{{ 补压中 ? '补压中…' : '补压历史楼层' }}</button>
                <button v-if="补压中" class="dj-btn danger" @click="点击停止补压">停止补压</button>
              </div>
              <p v-if="补压状态" :class="补压状态.失败数 > 0 && !补压状态.进行中 ? 'dj-err-line' : 'dj-ok-line'"><span>{{ 补压状态.状态文本 }}</span></p>
              <p class="dj-hint">只挑区间内的 AI 回复并自动带上相邻用户发言；填 1 开始会自动跳过第 0 层开场白（要压开场白可填 0）。每批完成立刻落盘，支持中途停止与断点续补；严格按上方「批大小」分组，也适合没用过导演的老聊天先补齐再开跑。</p>
              <label class="dj-check"><input type="checkbox" v-model="设置.记忆接口.独立配置" :aria-checked="!!设置.记忆接口.独立配置" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>为内置记忆单独配置模型 / 接口（推荐配便宜快模型）</label>
              <template v-if="设置.记忆接口.独立配置">
                <label class="dj-field">记忆接口地址<input v-model="设置.记忆接口.地址" class="dj-input" placeholder="留空自动沿用主导演接口地址" /></label>
                <label class="dj-field">记忆接口密钥<input v-model="设置.记忆接口.密钥" class="dj-input" type="password" placeholder="留空自动沿用主导演接口密钥" /></label>
                <div class="dj-ctl-field">
                  <span class="dj-ctl-lab">记忆模型</span>
                  <div class="dj-ctl-dd">
                    <button class="dj-select dj-ctl-dd-btn" aria-haspopup="listbox" :aria-expanded="打开的下拉 === '记忆模型'" @click="切下拉('记忆模型')" @keydown.esc="打开的下拉 = ''"><span class="dj-ctl-val">{{ 设置.记忆接口.模型 || '（留空沿用主导演模型）' }}</span><span class="dj-ctl-caret" aria-hidden="true"></span></button>
                    <ul v-if="打开的下拉 === '记忆模型'" class="dj-ctl-list" role="listbox" aria-label="记忆模型列表">
                      <li v-for="m in 设置.记忆接口.模型列表" :key="m" role="option" tabindex="0" :aria-selected="m === 设置.记忆接口.模型" v-bind="下拉项(() => (设置.记忆接口.模型 = m))">{{ m }}</li>
                      <li v-if="!(设置.记忆接口.模型列表 || []).length" class="dj-muted">还没有模型列表：点「获取记忆模型」</li>
                    </ul>
                  </div>
                  <input v-model="设置.记忆接口.模型" class="dj-input" placeholder="留空沿用主导演模型，建议填 Flash / DeepSeek 等快模型" />
                </div>
                <div class="dj-inline">
                  <button class="dj-btn" :disabled="记忆拉取中" @click="拉取记忆模型">{{ 记忆拉取中 ? '拉取中…' : '获取记忆模型' }}</button>
                  <button class="dj-btn" :disabled="记忆测试中" @click="点击测试记忆连接">{{ 记忆测试中 ? '测试中…' : '测试记忆接口' }}</button>
                  <label class="dj-field inline">最大token<input v-model.number="设置.记忆接口.最大token" type="number" min="0" max="131072" placeholder="0=跟随主接口" /></label>
                  <label class="dj-field inline">温度<input v-model.number="设置.记忆接口.温度" type="number" step="0.1" min="0" max="2" /></label>
                  <label class="dj-check"><input type="checkbox" v-model="设置.记忆接口.流式" :aria-checked="!!设置.记忆接口.流式" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>流式</label>
                  <label class="dj-check"><input type="checkbox" v-model="设置.记忆接口.直连跟随主接口" :aria-checked="!!设置.记忆接口.直连跟随主接口" role="switch" @change="切直连" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>直连跟随主接口（当前：{{ 设置.接口.直连 ? '直连' : '酒馆转发' }}）</label>
                  <label v-if="!设置.记忆接口.直连跟随主接口" class="dj-check"><input type="checkbox" v-model="设置.记忆接口.直连" :aria-checked="!!设置.记忆接口.直连" role="switch" @change="切直连" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>单独直连</label>
                </div>
                <p v-if="!记忆接口诊断.可用" class="dj-err-line"><span>{{ 记忆接口诊断.提示 }}</span></p>
                <p v-if="记忆测试结果" :class="记忆测试结果.可用 ? 'dj-ok-line' : 'dj-err-line'"><span>[{{ 记忆测试结果.类别 }}] {{ 记忆测试结果.提示 }}</span></p>
              </template>
              <label class="dj-check"><input type="checkbox" v-model="设置.向量接口.启用" :aria-checked="!!设置.向量接口.启用" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>启用向量混合召回（可选，超 250 条时与本地 BM25 融合）</label>
              <p class="dj-hint">不启用时自动走零开销纯本地「角色精确匹配 + 中文 BM25」动态召回；启用后向量独立缓存于浏览器 IndexedDB，绝不增大聊天文件，超时或故障自动秒退本地。</p>
              <template v-if="设置.向量接口.启用">
                <p v-if="向量状态.连续失败 > 0" class="dj-err-line"><span>向量接口已连续失败 {{ 向量状态.连续失败 }} 次{{ 向量状态.冷却中 ? `（冷却中，剩余 ${向量状态.冷却剩余秒}s，当前自动走本地 BM25）` : '' }}：{{ 向量状态.最后错误 || '请检查向量接口配置' }}</span><button class="dj-btn dj-mini" @click="重置向量熔断">重置重试</button></p>
                <label class="dj-field">向量接口地址<input v-model="设置.向量接口.地址" class="dj-input" placeholder="OpenAI /embeddings 兼容地址，如 https://api.siliconflow.cn/v1" /></label>
                <label class="dj-field">向量接口密钥<input v-model="设置.向量接口.密钥" class="dj-input" type="password" placeholder="sk-..." /></label>
                <div class="dj-ctl-field">
                  <span class="dj-ctl-lab">向量模型</span>
                  <div class="dj-ctl-dd">
                    <button class="dj-select dj-ctl-dd-btn" aria-haspopup="listbox" :aria-expanded="打开的下拉 === '向量模型'" @click="切下拉('向量模型')" @keydown.esc="打开的下拉 = ''"><span class="dj-ctl-val">{{ 设置.向量接口.模型 || '（请选择或手填 Embedding 模型）' }}</span><span class="dj-ctl-caret" aria-hidden="true"></span></button>
                    <ul v-if="打开的下拉 === '向量模型'" class="dj-ctl-list" role="listbox" aria-label="向量模型列表">
                      <li v-for="m in 设置.向量接口.模型列表" :key="m" role="option" tabindex="0" :aria-selected="m === 设置.向量接口.模型" v-bind="下拉项(() => (设置.向量接口.模型 = m))">{{ m }}</li>
                      <li v-if="!(设置.向量接口.模型列表 || []).length" class="dj-muted">还没有模型列表：点「获取向量模型」</li>
                    </ul>
                  </div>
                  <input v-model="设置.向量接口.模型" class="dj-input" placeholder="如 BAAI/bge-m3 或 text-embedding-3-small" />
                </div>
                <div class="dj-inline">
                  <button class="dj-btn" :disabled="向量拉取中" @click="拉取向量模型">{{ 向量拉取中 ? '拉取中…' : '获取向量模型' }}</button>
                  <button class="dj-btn" :disabled="向量测试中" @click="点击测试向量连接">{{ 向量测试中 ? '测试中…' : '测试向量接口' }}</button>
                  <button class="dj-btn" @click="点击清空向量缓存">清空本地缓存（{{ 向量缓存数 }}条）</button>
                  <label class="dj-field inline">超时(ms)<input v-model.number="设置.向量接口.超时毫秒" type="number" min="2000" max="60000" step="1000" /></label>
                </div>
                <p v-if="向量测试结果" :class="向量测试结果.可用 ? 'dj-ok-line' : 'dj-err-line'"><span>{{ 向量测试结果.提示 }}</span></p>
              </template>
            </template>
          </div>

          <div class="dj-card is-fold" :class="{ open: 展开集.includes('决策模型') }">
            <div class="dj-card-h" v-bind="折头('决策模型')">决策模型<span class="k">可选 Gemini Decisions API（门控 / 精排 / 雷达 / 质检）</span></div>
            <label class="dj-check"><input type="checkbox" v-model="设置.决策.启用" :aria-checked="!!设置.决策.启用" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>启用决策模型辅助（关闭时完全走原有逻辑，零额外请求）</label>
            <p class="dj-hint">基于结构化判定接口实现低延迟事前门控、记忆两阶段精排、前置语义雷达与后置质检；超时或未配置自动静默回退。</p>
            <template v-if="设置.决策.启用">
              <label class="dj-field">决策接口地址<input v-model="设置.决策.地址" class="dj-input" placeholder="https://generativelanguage.googleapis.com/v1beta/decisions" /></label>
              <label class="dj-field">决策模型<input v-model="设置.决策.模型" class="dj-input" placeholder="gemini-decision-2" /></label>
              <div class="dj-ctl-field">
                <span class="dj-ctl-lab">决策接口密钥（已识别 {{ 决策密钥数 }} 个）</span>
                <textarea v-model="设置.决策.密钥" class="dj-input" rows="3" placeholder="支持多行填入多个 API Key（一行一个或逗号分隔），自动轮询与 429 冷却切换"></textarea>
              </div>
              <p class="dj-hint">支持多行 Key 池轮询；若某 Key 触发限流会自动冷却并切到下一把。</p>
              <div class="dj-inline">
                <label class="dj-field inline">超时(秒)<input v-model.number="设置.决策.超时秒数" type="number" min="3" max="60" step="1" /></label>
                <label class="dj-field inline">拦截阈值<input v-model.number="设置.决策.拦截阈值" type="number" min="0.5" max="0.98" step="0.02" /></label>
                <label class="dj-field inline">记忆最低分<input v-model.number="设置.决策.记忆最低分" type="number" min="0.5" max="3" step="0.1" /></label>
              </div>
              <label class="dj-check"><input type="checkbox" v-model="设置.决策.事前校准门控" :aria-checked="!!设置.决策.事前校准门控" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>事前校准门控（低风险直接秒放行，跳过生成式 LLM）</label>
              <label class="dj-check"><input type="checkbox" v-model="设置.决策.记忆精排" :aria-checked="!!设置.决策.记忆精排" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>内置记忆决策精排（从本地预筛候选中精选最相关事实卡）</label>
              <label class="dj-check"><input type="checkbox" v-model="设置.决策.前置决策" :aria-checked="!!设置.决策.前置决策" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>导演前置语义雷达（判定在场角色与触发伏笔/因果债/隐秘）</label>
              <label class="dj-check"><input type="checkbox" v-model="设置.决策.后置质检" :aria-checked="!!设置.决策.后置质检" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>导演后置质检（检测剧透越界、镜头外全知与无依据高冲击跃迁）</label>
              <div class="dj-ctl-field">
                <span class="dj-ctl-lab">后置质检处置</span>
                <div class="dj-ctl-dd">
                  <button class="dj-select dj-ctl-dd-btn" aria-haspopup="listbox" :aria-expanded="打开的下拉 === '质检处置'" @click="切下拉('质检处置')" @keydown.esc="打开的下拉 = ''"><span class="dj-ctl-val">{{ 设置.决策.质检处置 }}</span><span class="dj-ctl-caret" aria-hidden="true"></span></button>
                  <ul v-if="打开的下拉 === '质检处置'" class="dj-ctl-list" role="listbox" aria-label="后置质检处置">
                    <li v-for="项 in ['仅告警', '自动拦截']" :key="项" role="option" tabindex="0" :aria-selected="项 === 设置.决策.质检处置" v-bind="下拉项(() => (设置.决策.质检处置 = 项 as '仅告警' | '自动拦截'))">{{ 项 }}</li>
                  </ul>
                </div>
              </div>
              <div class="dj-inline">
                <button class="dj-btn" :disabled="决策测试中" @click="点击测试决策连接">{{ 决策测试中 ? '测试中…' : '测试决策接口' }}</button>
                <button class="dj-btn" @click="重置决策密钥">重置决策密钥状态</button>
              </div>
              <template v-if="决策测试状态">
                <p :class="决策测试状态.ok ? 'dj-ok-line' : 'dj-err-line'">
                  <span>{{ 决策测试状态.ok ? `连接正常：${决策测试状态.可用数}/${决策测试状态.总数} 可用（平均 ${决策测试状态.平均耗时ms}ms）` : `测试未通过：${决策测试状态.可用数}/${决策测试状态.总数} 可用` }}</span>
                </p>
                <p v-for="项 in 决策测试状态.明细" :key="`${项.序号}-${项.掩码}`" :class="项.ok ? 'dj-muted' : 'dj-err-line'">
                  <span>Key #{{ 项.序号 }}（{{ 项.掩码 || '无密钥' }}）：{{ 项.ok ? `可用 · ${项.耗时ms}ms` : `失败（${项.耗时ms}ms）· ${项.错误 || '请求异常'}` }}</span>
                </p>
              </template>
            </template>
          </div>

          <div class="dj-card is-fold" :class="{ open: 展开集.includes('提示词') }">
            <div class="dj-card-h" v-bind="折头('提示词')">提示词<span class="k">开关与标签过滤</span></div>
            <label class="dj-check"><input type="checkbox" v-model="设置.导演.预填充" :aria-checked="!!设置.导演.预填充" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>预填充</label>
            <label class="dj-check"><input type="checkbox" v-model="设置.导演.读取世界书" :aria-checked="!!设置.导演.读取世界书" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>引擎读世界书</label>
            <label class="dj-check"><input type="checkbox" v-model="设置.导演.读取全局世界书" :aria-checked="!!设置.导演.读取全局世界书" role="switch" /><span class="dj-ctl-sw" aria-hidden="true"><span class="dj-ctl-knob"></span></span>包含全局世界书</label>
            <div class="dj-ctl-field"><span class="dj-ctl-lab">世界书排除</span><textarea v-model="世界书排除文本" class="dj-input" rows="3" placeholder="标题里含这些字就排除，一行一条，如&#10;[mvu_update]"></textarea></div>
            <p class="dj-hint">条目<b>标题或备注里含这些字就排除</b>（不分大小写），不用写全名——填一条 [mvu_update] 就能排掉 [mvu_update]1、[mvu_update]2…；导演自己写的条目本来就自动排除。</p>
            <div class="dj-ctl-field">
              <span class="dj-ctl-lab">标签过滤模式</span>
              <div class="dj-ctl-dd">
                <button class="dj-select dj-ctl-dd-btn" aria-haspopup="listbox" :aria-expanded="打开的下拉 === '标签模式'" @click="切下拉('标签模式')" @keydown.esc="打开的下拉 = ''"><span class="dj-ctl-val">{{ 设置.标签.模式 }}</span><span class="dj-ctl-caret" aria-hidden="true"></span></button>
                <ul v-if="打开的下拉 === '标签模式'" class="dj-ctl-list" role="listbox" aria-label="标签过滤模式">
                  <li v-for="模 in ['排除', '只读']" :key="模" role="option" tabindex="0" :aria-selected="模 === 设置.标签.模式" v-bind="下拉项(() => (设置.标签.模式 = 模 as '排除' | '只读'))">{{ 模 }}</li>
                </ul>
              </div>
            </div>
            <textarea v-model="标签列表文本" class="dj-input" rows="3" placeholder="一行一条，标签名或 /正则/标志，如&#10;thinking&#10;aftertalk&#10;/【系统】[\s\S]*?【\/系统】/g"></textarea>
            <p class="dj-hint">支持直接写标签名，或写 <code>/正则/标志</code>（可混写；只读模式下正则有捕获组时优先取括号内内容）。</p>
            <p v-if="标签正则错误.length" class="dj-err-line"><span>以下正则语法无效（将跳过）：{{ 标签正则错误.map(e => `${e.raw}（${e.error}）`).join('；') }}</span></p>
          </div>
        </section>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { 应显示更新弹条 } from '../共用/更新弹条判定';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { 本章进度文本, 世界时间天数 } from './提醒';
import { 截断核验文本 } from './可观测摘要';
import { 取根变量, 层序, 悬浮球直径, 弹窗变量, 弹窗兜底配色, 取弹窗配色, 深色 } from './主题';
import { useSettingsStore, 立即保存设置, 删除全局接口预设 } from './settings';
import { useHost } from './host';
import {
  UI_KEY, useConsoleStore, useDeathStore, useDebugStore, useStateStore, useUpdatingStore,
  clearAllData, 读离线状态, 清推进失败, 设自动暂停, 写已剧终, 熔断阈值,
} from './state';

import { 档位标准, 类型标准, 取命运规则 } from './引擎规则';
import { 伏笔时间轴, 最新AI回复楼层 } from './取料';
import { 取到期伏笔 } from './证据链';
import { fetchModelList, 诊断接口配置, 测试连接, 测试向量连接, 向量模型列表基址, 直连是否已降级, 重置直连降级, type 测试连接结果 } from './api';
import { 计算判据 } from './指标';
import { 章回受管, 章回键, 伏笔受管, 伏笔键, 裂缝受管, 裂缝键, 暗钟受管, 暗钟键, 错位受管, 错位键, 因果债受管, 因果债键, 诱惑受管, 诱惑键, 两难受管, 两难键, 试探受管, 试探键, 切换揭开, 折叠中, 折叠文案, 揭开提示 } from './防剧透';
import { 读书纲覆盖, 写书纲覆盖, 读玩家纸条, 写玩家纸条, 读聊天内置记忆, 写聊天内置记忆, type 玩家纸条 as 玩家纸条类型 } from './运行状态';
import { 挂靠伏笔, 规范化书纲覆盖, type 书纲覆盖 as 书纲覆盖类型 } from './书纲';
import { 是终态 } from './字段表';
import { 提交账本变更 } from './账本变更';
import { 计算运行状态, 球悬停文案 } from './球状态';
import { 显示气泡, 藏气泡 } from './球气泡';
import { setToastAnchor, setToastColors, setToastSuppressed, 设提示档位, 提示档列表, 订阅提示条状态, toastError, toastSuccess, toastWarning } from './toast';
import { 重新推进, 中止导演推进 } from './update';
import { remove本幕指令, renew本幕指令, sync编剧备忘, 平静前指令作废, 台上文本 } from './注入';
import { 列出导演条目, 清空导演条目 } from './世界书落点';
import { 使用面板机制 } from '../共用/面板机制';
import { 解析名单 } from '../共用/世界书排除';
import { 规范标签规则项, 校验标签规则 } from '../共用/楼层标签过滤';
import { 伏笔状态列表, 冲突阶段列表, 弧线阶段列表, 偏离度列表, 记忆来源列表, 节拍列表, 类型列表, 裂缝阶段列表, 两难状态列表, 倒计时状态列表, 错位状态列表, 因果债状态列表, 暴露阶段列表, 诱惑状态列表, 局势退路状态列表, 势位状态列表, type 死亡抉择, type 判据, type 伏笔, type 证据引用, type 章义务, type 裂缝阶段, type 两难状态, type 倒计时状态, type 错位状态, type 因果债状态, type 暴露阶段, type 诱惑状态, type 局势退路状态, type 势位状态 } from './schema';
import { 解析记忆接口配置, 读记忆运行状态, 重置记忆失败状态, 中止内置记忆压缩, 手动补压区间内置记忆, 停止手动补压, type 记忆运行状态, type 补压进度 } from './导演记忆';
import { 读向量运行状态, 重置向量失败状态, 读向量缓存条数, 清空向量缓存, type 向量运行状态 } from './记忆向量';
import { 测试决策接口, 解析决策密钥池, 重置决策密钥状态, type 决策测试结果 } from './决策模型';
import { 判定达成 } from './章契约';
import { 导出账本备份文本, 解析账本备份文本 } from './数据备份';
import { klona } from 'klona';
import { 建导演命令 } from './导演命令';

const 类型说明表: Record<string, string> = Object.fromEntries(
  Object.entries(类型标准 as Record<string, { 一句话: string } | undefined>).map(([k, v]) => [k, v?.一句话 ?? k]),
);
function 类型说明(类型: string): string {
  return !类型 || 类型 === '不限' ? '不限' : 类型说明表[类型] ?? 类型;
}

const stateStore = useStateStore();
const settingsStore = useSettingsStore();
const debugStore = useDebugStore();
const consoleStore = useConsoleStore();
const updatingStore = useUpdatingStore();
const deathStore = useDeathStore();

const 面板 = 使用面板机制({
  面板类名: 'dj-panel',
  阴影变量: '--dj-shadow',
  球直径: 悬浮球直径,
  阴影层序: 层序.面板阴影,
  面板宽: 480,
  面板高: 640,
  大面板宽: 980,
  大面板高: 700,
  默认大面板: true,
  提示条: { 取配色: 取弹窗配色, 设配色: setToastColors, 设锚点: setToastAnchor, 设抑制: setToastSuppressed },
  存储: {
    读全局: () => useHost().vars.get({ type: 'global' })?.[UI_KEY],
    写全局: 值 => useHost().vars.insertOrAssign({ [UI_KEY]: 值 }, { type: 'global' }),
    读本地: () => localStorage.getItem('剧情导演_界面'),
    写本地: 文本 => localStorage.setItem('剧情导演_界面', 文本),
  },
});

const {
  rootEl,
  panelRef,
  headerEl,
  parentWin,
  theme,
  panelOpen,
  orbStyle,
  panelStyleRef,
  onOrbPointerDown: 原始按球,
  onOrbClick: 原始点球,
  onPanelPointerDown,
  closePanel: 原始收起,
  淡出阴影,
  isNarrow,
  isWide,
  切换大面板,
  贴球锚点,
  同步贴球锚点,
} = 面板;
void rootEl; void panelRef; void headerEl;

const 收起中 = ref(false);
let 收起定时器: ReturnType<typeof setTimeout> | null = null;
function closePanel() {
  if (!panelOpen.value || 收起中.value) return;
  const 减少动效 = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (减少动效) {
    原始收起();
    return;
  }
  收起中.value = true;
  淡出阴影(160);
  收起定时器 = setTimeout(() => {
    收起定时器 = null;
    收起中.value = false;
    原始收起();
  }, 155);
}
let 球拖动起点: { x: number; y: number } | null = null;
let 球刚拖动过 = false;
function onOrbPointerDown(e: PointerEvent) {
  球拖动起点 = { x: e.clientX, y: e.clientY };
  球刚拖动过 = false;
  原始按球(e);
}
function onOrbClick() {
  if (球刚拖动过) { 球刚拖动过 = false; return; }
  if (panelOpen.value) {
    closePanel();
    return;
  }
  if (收起定时器) {
    clearTimeout(收起定时器);
    收起定时器 = null;
    收起中.value = false;
  }
  原始点球();
}

const 账本 = computed(() => stateStore.data);
const 设置 = computed(() => settingsStore.settings);
const debug = computed(() => debugStore.log);
const 更新中 = computed(() => updatingStore.active);
const 死亡待决 = computed(() => deathStore.pending || (!!账本.value.待决死亡 && !账本.value.死亡抉择));

const 命令 = 建导演命令({
  账本: () => 账本.value,
  恢复账本: 改前 => {
    stateStore.data = 改前;
  },
  设置: () => 设置.value,
  提交: 副作用 => 提交账本变更(账本.value, 设置.value, 副作用),
  写已剧终,
  同步备忘: 要写 => sync编剧备忘(账本.value, 要写, 设置.value),
  清世界书条目: () => {
    void 清空导演条目()
      .then(({ 删掉, 疑似 }) => {
        if (删掉.length > 0) toastSuccess('已删除世界书条目 ' + 删掉.length + ' 条', '剧情导演');
        if (疑似.length > 0) {
          const 前几条 = 疑似.slice(0, 3).map(项 => 项.书 + '#' + 项.条目);
          toastWarning('还有 ' + 疑似.length + ' 条疑似旧版命名（' + 前几条.join('、') + '…）—— 插件不再自动删除，请手动清理', '剧情导演');
        }
      })
      .catch(error => console.warn('[剧情导演] 删除世界书条目失败:', error));
  },
  撤本幕指令: remove本幕指令,
  中止运行中: () => {
    中止导演推进('总开关已关闭');
    中止内置记忆压缩('总开关已关闭');
  },
  重注本幕: 暂停 => renew本幕指令(账本.value, 设置.value, 暂停),
  清空并重载: () => {
    clearAllData();
    stateStore.reload();
    return stateStore.data;
  },
  结算死亡: () => deathStore.settle(),
  设自动暂停,
  清推进失败,
  提示: 消息 => toastSuccess(消息, '剧情导演'),
  日志: 消息 => console.info(`[剧情导演] ${消息}`),
});
const 死亡选项: 死亡抉择[] = ['视角转移', '世界观内复活', '剧终结算'];

const 更新弹条ID = '剧情导演_更新弹条';
let 更新弹条El: HTMLElement | null = null;
let 弹条开始时刻 = 0;
let 弹条计时器: ReturnType<typeof setInterval> | null = null;

function 弹条计时文本(): string {
  const 秒 = Math.max(0, Math.floor((Date.now() - (弹条开始时刻 || Date.now())) / 1000));
  return `${String(Math.floor(秒 / 60)).padStart(2, '0')}:${String(秒 % 60).padStart(2, '0')}`;
}

const 更新弹条CSS =
  `position:fixed;top:0;left:0;z-index:${层序.更新弹条};display:none;align-items:center;gap:8px;min-height:36px;padding:6px 6px 6px 13px;border-radius:999px;` +
  `background:var(${弹窗变量.bg},${弹窗兜底配色.bg});border:1px solid color-mix(in srgb,var(${弹窗变量.accent},${弹窗兜底配色.accent}) 42%,transparent);color:var(${弹窗变量.text},${弹窗兜底配色.text});` +
  `font:12.5px/1.4 ${深色.body};box-shadow:0 10px 26px rgba(0,0,0,.22);user-select:none;white-space:nowrap;cursor:pointer;` +
  `transform-origin:left center;animation:djPillIn .22s cubic-bezier(.22,1,.36,1);`;

function 应用弹条配色(el: HTMLElement) {
  const 配色 = 取弹窗配色(theme.value) as unknown as Record<string, string>;
  for (const [键, 变量] of Object.entries(弹窗变量) as [string, string][]) {
    if (配色[键]) el.style.setProperty(变量, 配色[键]);
  }
}

function 定位更新弹条() {
  const el = 更新弹条El;
  const pw = parentWin.value;
  if (!el || !el.isConnected || !pw) return;
  const vw = pw.innerWidth;
  const vh = pw.innerHeight;
  if (vw < 700) {
    el.style.whiteSpace = 'normal';
    el.style.maxWidth = `${Math.min(240, vw - 96)}px`;
  }
  const w = el.offsetWidth || 200;
  const h = el.offsetHeight || 36;
  const { x: 心x, y: 心y, r: 半径 } = 贴球锚点.value;
  let left = 心x - 半径 - w - 10;
  if (left < 8) left = 心x + 半径 + 10;
  left = Math.min(Math.max(left, 8), Math.max(8, vw - w - 8));
  const top = Math.min(Math.max(心y - h / 2, 8), Math.max(8, vh - h - 8));
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
}

function 确保更新弹条(doc: Document): HTMLElement {
  doc.getElementById(更新弹条ID)?.remove();
  if (!doc.getElementById('dj-pill-style')) {
    const style = doc.createElement('style');
    style.id = 'dj-pill-style';
    style.textContent =
      '@keyframes dj-pill-spin{to{transform:rotate(360deg)}}' +
      '@keyframes djPillIn{from{opacity:0;transform:translateX(8px)}to{opacity:1;transform:none}}' +
      `#${更新弹条ID} .dj-pill-cancel:hover{border-color:var(${弹窗变量.accent},${弹窗兜底配色.accent})!important;color:var(${弹窗变量.accent},${弹窗兜底配色.accent})!important;background:color-mix(in srgb,var(${弹窗变量.accent},${弹窗兜底配色.accent}) 14%,transparent)!important}` +
      `@media (prefers-reduced-motion: reduce){#${更新弹条ID},#${更新弹条ID} *{animation:none!important}}`;
    doc.head.appendChild(style);
  }
  const el = doc.createElement('div');
  el.id = 更新弹条ID;
  el.style.cssText = 更新弹条CSS;
  应用弹条配色(el);
  el.innerHTML =
    `<span style="width:13px;height:13px;border-radius:50%;border:2px solid var(${弹窗变量.border},${弹窗兜底配色.border});border-top-color:var(${弹窗变量.accent},${弹窗兜底配色.accent});display:inline-block;animation:dj-pill-spin .9s linear infinite;flex:none;box-sizing:border-box;"></span>` +
    `<span class="dj-pill-msg"></span>` +
    `<span class="dj-pill-clock" style="opacity:.82;font-family:${深色.num};font-size:11.5px;font-variant-numeric:tabular-nums;">${弹条计时文本()}</span>` +
    `<button type="button" class="dj-pill-cancel" style="margin-left:2px;height:24px;padding:0 10px;border-radius:999px;border:1px solid var(${弹窗变量.border},${弹窗兜底配色.border});background:transparent;color:inherit;font:500 11.5px ${深色.body};cursor:pointer;transition:border-color .15s,color .15s,background .15s;">中断</button>`;
  el.querySelector('.dj-pill-cancel')?.addEventListener('click', ev => {
    ev.stopPropagation();
    updatingStore.cancel();
  });
  el.addEventListener('click', () => {
    panelOpen.value = true;
  });
  doc.body.appendChild(el);
  return el;
}

function 清弹条计时器() {
  if (!弹条计时器) return;
  clearInterval(弹条计时器);
  弹条计时器 = null;
}

function 销毁更新弹条() {
  清弹条计时器();
  更新弹条El?.remove();
  更新弹条El = null;
}

function 同步弹条配色与可见性(doc: Document, message: string) {
  const 刚新建 = !更新弹条El || !更新弹条El.isConnected;
  if (刚新建) 更新弹条El = 确保更新弹条(doc);
  应用弹条配色(更新弹条El!);
  const msg = 更新弹条El!.querySelector('.dj-pill-msg');
  if (msg) msg.textContent = message || '导演编排中…';
  更新弹条El!.style.display = 'flex';
  if (刚新建) {
    更新弹条El!.style.animation = 'none';
    void 更新弹条El!.offsetWidth;
    更新弹条El!.style.animation = '';
  }
  if (!弹条计时器) {
    弹条计时器 = setInterval(() => {
      const clock = 更新弹条El?.querySelector('.dj-pill-clock');
      if (clock) clock.textContent = 弹条计时文本();
    }, 1000);
  }
  定位更新弹条();
}

watch(更新中, (active, prev) => {
  if (active && !prev) 弹条开始时刻 = Date.now();
  if (!active) 弹条开始时刻 = 0;
});

watch(theme, () => {
  if (更新弹条El?.isConnected) 应用弹条配色(更新弹条El);
});

watch([更新中, () => updatingStore.message, panelOpen, () => 设置.value.导演.提示条], ([active, message, open, 提示模式]) => {
  const doc = parentWin.value?.document;
  if (!doc) return;
  if (!应显示更新弹条(!!active, !!open, 提示模式)) {
    清弹条计时器();
    更新弹条El?.remove();
    更新弹条El = null;
    return;
  }
  if (!弹条开始时刻) 弹条开始时刻 = Date.now();
  同步弹条配色与可见性(doc, message);
});

watch(贴球锚点, () => {
  if (更新弹条El && 更新弹条El.isConnected && 更新弹条El.style.display !== 'none') 定位更新弹条();
});

onUnmounted(() => {
  销毁更新弹条();
  if (收起定时器) clearTimeout(收起定时器);
  收起定时器 = null;
});

const 本章进度 = computed(() => 本章进度文本(账本.value, Number(账本.value?.已分析轮数) || 0));
const 世界天数 = computed(() => (账本.value ? 世界时间天数(账本.value) : 0));

const 页列表 = ['本幕', '书纲', '账本', '日志', '设置'] as const;
const 当前页 = ref<(typeof 页列表)[number]>('本幕');
const 新红线 = ref('');
const 新保护角色 = ref('');
const 拉取中 = ref(false);
const 命运规则 = computed(() => 取命运规则(设置.value.导演.强度档位));
const 时间轴 = (s: (typeof 账本.value.伏笔)[number]) => 伏笔时间轴(s, Number(账本.value.已分析轮数) || 0);
const 受保护 = (id: string) => (设置.value.导演.保护角色 ?? []).includes(id);
function 切保护(id: string) {
  const 名单 = 设置.value.导演.保护角色 ?? (设置.value.导演.保护角色 = []);
  const idx = 名单.indexOf(id);
  if (idx >= 0) 名单.splice(idx, 1);
  else 名单.push(id);
}
const 正在改名角色 = ref('');
const 新角色名输入 = ref('');
function 开始改角色名(旧名: string) {
  正在改名角色.value = 正在改名角色.value === 旧名 ? '' : 旧名;
  新角色名输入.value = 正在改名角色.value ? 旧名 : '';
}
function 确认改角色名(旧名: string) {
  const 新名 = 新角色名输入.value.trim();
  if (!新名 || 新名 === 旧名) {
    正在改名角色.value = '';
    return;
  }
  if (命令.重命名角色(旧名, 新名)) {
    toastSuccess(`已将「${旧名}」改为「${新名}」并全账本同步`, '剧情导演');
    正在改名角色.value = '';
    新角色名输入.value = '';
  }
}
function 收档角色(id: string) {
  if (命令.归档角色命运(id)) toastSuccess(`已将「${id}」收进历史档案`, '剧情导演');
}
function 删关系(角色ID: string, 对方ID: string) {
  if (命令.删除角色关系(角色ID, 对方ID)) toastSuccess(`已移除「${角色ID}」与「${对方ID}」的关系`, '剧情导演');
}
const 命运状态类 = (状态: string) =>
  状态 === '死亡' ? 'dead' : 状态 === '离开' || 状态 === '失踪' ? 'gone' : 状态 === '受伤' ? 'warn' : '';

const 根变量 = computed(() => 取根变量(theme.value));
const 副标题 = computed(() => {
  const t = 账本.value.张力?.当前 ?? 0;
  const 节拍 = 账本.value.当前指令?.节拍;
  return `${节拍 ? '本幕 ' + 节拍 : '待命'} · 张力 ${t}/10`;
});
const 活跃冲突 = computed(() => (账本.value.冲突 ?? []).filter(c => !是终态.冲突(c)));

const 书纲顶层配置 = computed(() => {
  const 纲 = 账本.value.书纲;
  if (!纲) return [];
  const 欲 = 纲.欲望;
  const 欲提示 = 欲 && (欲.为什么是现在 || 欲.输了失去)
    ? `${欲.为什么是现在 ? `为什么是现在：${欲.为什么是现在}；` : ''}${欲.输了失去 ? `输了会失去：${欲.输了失去}` : ''}`
    : '';
  return [
    { 字段: '题材基调' as 书纲顶层字段, 标题: '题材基调', 说明: '（锚定当前世界观与叙事基调，防跨题材串戏）', 值: 书纲覆盖.value.题材基调 ?? 纲.题材基调 ?? '', 占位: '例：现代都市悬疑·冷峻克制 / 赛博朋克 / 校园治愈日常 / 古风写实正剧', 提示: '' },
    { 字段: '核心问题' as 书纲顶层字段, 标题: '核心问题', 说明: '', 值: 书纲覆盖.value.核心问题 ?? 纲.核心问题, 占位: '这本书最终回答什么', 提示: '' },
    { 字段: '欲望' as 书纲顶层字段, 标题: '主角欲望', 说明: '（具体、可失败；这一幕推进或复杂化它了吗）', 值: 书纲覆盖.value.欲望 ?? 欲?.想要 ?? '', 占位: '例：把妹妹从北区带出来（不是「变强」）', 提示: 欲提示 },
    { 字段: 'B线' as 书纲顶层字段, 标题: 'B 线', 说明: '（谁 · 在争什么；主题在这里讨论）', 值: 书纲覆盖.value.B线 ?? 纲.B线?.争什么 ?? '', 占位: '例：和 Joel 争「救人到底值不值」', 提示: 纲.B线?.现在到哪 ? `现在到哪：${纲.B线.现在到哪}${纲.B线?.谁 ? `（${纲.B线.谁}）` : ''}` : '' },
  ];
});
function 伏笔证据组(s: 伏笔): { 类: string; 列: 证据引用[] }[] {
  return (
    [
      { 类: '埋设', 列: s.埋设证据 ?? [] },
      { 类: '回响', 列: s.中间回响 ?? [] },
      { 类: '兑现', 列: s.兑现证据 ?? [] },
    ]
  ).filter(g => g.列.length > 0);
}
function 剧透交互(可点: boolean, 折叠: boolean, 键: string) {
  if (!可点) return {};
  const 触发 = () => 点开(键);
  return {
    role: 'button',
    tabindex: 0,
    title: 揭开提示(折叠),
    onClick: 触发,
    onKeydown: (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        触发();
      }
    },
  };
}

const 防剧透开关 = computed(() => ({ 防剧透伏笔: 设置.value.导演.防剧透伏笔, 防剧透章回: 设置.value.导演.防剧透章回 }));
const 已揭开 = ref<Set<string>>(new Set());
const 点开 = (键: string) => { 已揭开.value = 切换揭开(已揭开.value, 键); };

type 防剧透类 = '伏笔' | '章回' | '裂缝' | '暗钟' | '错位' | '因果债' | '诱惑' | '两难' | '试探';
const 防剧透判定表: Record<防剧透类, (...args: any[]) => boolean> = {
  伏笔: (条: 伏笔) => 伏笔受管(防剧透开关.value, 条.状态),
  章回: () => 章回受管(防剧透开关.value, 账本.value.章回?.计划高潮),
  裂缝: (阶段: string) => 裂缝受管(防剧透开关.value, 阶段),
  暗钟: (可见性: string, 状态: string) => 暗钟受管(防剧透开关.value, 可见性, 状态),
  错位: (状态: string, 真相偏差?: string) => 错位受管(防剧透开关.value, 状态, 真相偏差),
  因果债: (状态: string, 反噬方向?: string) => 因果债受管(防剧透开关.value, 状态, 反噬方向),
  诱惑: (状态: string, 隐性代价?: string) => 诱惑受管(防剧透开关.value, 状态, 隐性代价),
  两难: (状态: string) => 两难受管(防剧透开关.value, 状态),
  试探: (阶段: string, 下一步试探?: string) => 试探受管(防剧透开关.value, 阶段, 下一步试探),
};
const 防剧透可点 = (类: 防剧透类, ...args: any[]) => 防剧透判定表[类](...args);
const 防剧透折叠中 = (类: 防剧透类, 键: string, ...args: any[]) => 折叠中(防剧透可点(类, ...args), 已揭开.value, 键);
const 伏笔可点 = (条: 伏笔) => 防剧透可点('伏笔', 条);
const 伏笔折叠中 = (条: 伏笔) => 防剧透折叠中('伏笔', 伏笔键(条.编号), 条);
const 章回可点 = () => 防剧透可点('章回');
const 章回折叠中 = () => 防剧透折叠中('章回', 章回键);
const 裂缝可点 = (阶段: string) => 防剧透可点('裂缝', 阶段);
const 裂缝折叠中 = (角色ID: string, 阶段: string) => 防剧透折叠中('裂缝', 裂缝键(角色ID), 阶段);
const 暗钟可点 = (可见性: string, 状态: string) => 防剧透可点('暗钟', 可见性, 状态);
const 暗钟折叠中 = (名: string, 可见性: string, 状态: string) => 防剧透折叠中('暗钟', 暗钟键(名), 可见性, 状态);
const 错位可点 = (状态: string, 真相偏差?: string) => 防剧透可点('错位', 状态, 真相偏差);
const 错位折叠中 = (谁: string, 事项: string, 状态: string, 真相偏差?: string) => 防剧透折叠中('错位', 错位键(谁, 事项), 状态, 真相偏差);
const 因果债可点 = (状态: string, 反噬方向?: string) => 防剧透可点('因果债', 状态, 反噬方向);
const 因果债折叠中 = (名: string, 状态: string, 反噬方向?: string) => 防剧透折叠中('因果债', 因果债键(名), 状态, 反噬方向);
const 诱惑可点 = (状态: string, 隐性代价?: string) => 防剧透可点('诱惑', 状态, 隐性代价);
const 诱惑折叠中 = (名: string, 状态: string, 隐性代价?: string) => 防剧透折叠中('诱惑', 诱惑键(名), 状态, 隐性代价);
const 两难可点 = (状态: string) => 防剧透可点('两难', 状态);
const 两难折叠中 = (名: string, 状态: string) => 防剧透折叠中('两难', 两难键(名), 状态);
const 试探可点 = (阶段: string, 下一步试探?: string) => 防剧透可点('试探', 阶段, 下一步试探);
const 试探折叠中 = (隐秘事项: string, 怀疑者: string, 阶段: string, 下一步试探?: string) => 防剧透折叠中('试探', 试探键(隐秘事项, 怀疑者), 阶段, 下一步试探);

function 倒计时剩余文案(截止天: number, 状态: string): string {
  if (状态 !== '进行中') return `截止第 ${截止天} 天（${状态}）`;
  const 现天 = Number(账本.value.世界时间?.天数) || 0;
  const 剩 = Math.round((Number(截止天) - 现天) * 10) / 10;
  return 剩 <= 0 ? `已到期（截止第 ${截止天} 天，现第 ${Math.round(现天 * 10) / 10} 天）` : `剩余 ${剩} 天（截止第 ${截止天} 天）`;
}
const 改势位状态 = (名: string, 状态: 势位状态 | null) => 命令.改势位状态(名, 状态);
const 改诱惑交易状态 = (名: string, 状态: 诱惑状态 | null) => 命令.改诱惑交易状态(名, 状态);
const 改局势退路状态 = (名: string, 状态: 局势退路状态 | null) => 命令.改局势退路状态(名, 状态);
const 改立场裂缝 = (角色ID: string, 阶段: 裂缝阶段 | null) => 命令.改立场裂缝(角色ID, 阶段);
const 改两难状态 = (名: string, 状态: 两难状态 | null) => 命令.改两难状态(名, 状态);
const 改倒计时状态 = (名: string, 状态: 倒计时状态 | null) => 命令.改倒计时状态(名, 状态);
const 改认知错位状态 = (谁: string, 事项: string, 状态: 错位状态 | null) => 命令.改认知错位状态(谁, 事项, 状态);
const 改因果债状态 = (名: string, 状态: 因果债状态 | null) => 命令.改因果债状态(名, 状态);
const 改隐秘暴露阶段 = (隐秘事项: string, 怀疑者: string, 阶段: 暴露阶段 | null) => 命令.改隐秘暴露阶段(隐秘事项, 怀疑者, 阶段);
const 改伏笔状态 = (编号: number, 值: string) => 命令.改伏笔状态(编号, 值);
const 改冲突阶段 = (名: string, 值: string) => 命令.改冲突阶段(名, 值);
const 改弧线阶段 = (角色: string, 值: string) => 命令.改弧线阶段(角色, 值);

watch(当前页, () => {
  已揭开.value = new Set();
});

const 展开的证据 = ref<Set<string>>(new Set());
function 证据展开中(编号: number | string, 类: string): boolean {
  return 展开的证据.value.has(`${编号}:${类}`);
}
function 切换证据展开(编号: number | string, 类: string) {
  const 键 = `${编号}:${类}`;
  const 下一份 = new Set(展开的证据.value);
  if (下一份.has(键)) 下一份.delete(键);
  else 下一份.add(键);
  展开的证据.value = 下一份;
}
function 格式化证据条目(证: 证据引用): string {
  const 出处 = 证.记忆引用 || (Number(证.楼层) > 0 ? `第 ${证.楼层} 楼` : '无出处');
  return `${出处}${证.定位 === '待核' ? '·待核' : ''}${证.公开摘要 ? `「${证.公开摘要}」` : ''}`;
}
function 证据行(列表: 证据引用[], 展开: boolean): string {
  if (展开 || 列表.length <= 3) return 证据摘要(列表);
  return `共 ${列表.length} 条（第一条 ${格式化证据条目(列表[0])}；最后一条 ${格式化证据条目(列表[列表.length - 1])}）`;
}
function 证据摘要(列表: 证据引用[]): string {
  return 列表.map(格式化证据条目).join('、');
}
function 生效后果(命: { 持久后果?: { 内容: string; 状态: string }[] }): string[] {
  return (命.持久后果 ?? [])
    .filter(后 => (后.状态 === '持续' || 后.状态 === '已缓解') && String(后.内容 ?? '').trim())
    .map(后 => (后.状态 === '已缓解' ? `${后.内容}（已缓解）` : 后.内容));
}

const 引擎调试披露块 = computed(() =>
  debug.value
    ? [
        { key: '请求内容', label: '请求内容', text: debug.value.request ?? '', err: false },
        { key: 'AI 输出', label: 'AI 输出', text: debug.value.response ?? '', err: false },
        { key: '报错', label: '报错', text: debug.value.error ?? '', err: true },
      ]
    : [],
);
const 主接口数字输入配置 = [
  { key: '最大token', label: '最大token', step: undefined },
  { key: '温度', label: '创作温度', step: '0.1' },
] as const;
const 高级导演数字配置 = [
  { key: '快照保留份数', label: '快照保留份数', min: 1, max: 100 },
  { key: '接管轮数', label: '接管轮数（第 N 轮起编排）', min: 1, max: 20 },
  { key: '连续高阈值', label: '连续高张力阈值', min: 1, max: 10 },
  { key: '连续低阈值', label: '连续低张力阈值', min: 1, max: 10 },
] as const;
const 打开的下拉 = ref('');
function 切下拉(键: string) {
  打开的下拉.value = 打开的下拉.value === 键 ? '' : 键;
}
function 选下拉(应用: () => void) {
  应用();
  打开的下拉.value = '';
}
function 移到相邻项(e: KeyboardEvent, 方向: number) {
  const 项 = e.currentTarget as HTMLElement | null;
  const 兄弟 = 方向 > 0 ? 项?.nextElementSibling : 项?.previousElementSibling;
  if (兄弟 instanceof HTMLElement) 兄弟.focus();
}
const 挂载文档 = () => panelRef.value?.ownerDocument ?? rootEl.value?.ownerDocument ?? document;
let 已绑文档: Document | null = null;
function 记拖动松手(e: PointerEvent) {
  if (球拖动起点 && Math.hypot(e.clientX - 球拖动起点.x, e.clientY - 球拖动起点.y) > 4) 球刚拖动过 = true;
  球拖动起点 = null;
}
function 点外关下拉(e: MouseEvent) {
  const 目标 = e.target as HTMLElement | null;
  if (!目标 || !目标.closest || 目标.closest('.dj-ctl-dd')) return;
  打开的下拉.value = '';
}
onMounted(() => {
  已绑文档 = 挂载文档();
  已绑文档.addEventListener('click', 点外关下拉);
  已绑文档.addEventListener('pointerup', 记拖动松手);
});
onUnmounted(() => {
  已绑文档?.removeEventListener('click', 点外关下拉);
  已绑文档?.removeEventListener('pointerup', 记拖动松手);
  已绑文档 = null;
});

const 展开集 = ref<string[]>(['报错']);
function 切展开(键: string) {
  展开集.value = 展开集.value.includes(键) ? 展开集.value.filter(k => k !== 键) : [...展开集.value, 键];
}
function 折头(键: string) {
  return {
    role: 'button' as const,
    tabindex: 0,
    'aria-expanded': 展开集.value.includes(键),
    onClick: () => 切展开(键),
    onKeydown: (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        切展开(键);
      }
    },
  };
}
function 下拉项(应用: () => void) {
  return {
    onClick: () => 选下拉(应用),
    onKeydown: (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        选下拉(应用);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        移到相邻项(e, 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        移到相邻项(e, -1);
      }
    },
  };
}
const 名单配置 = computed(() => [
  { 标题: '红线（优先于一切指令与档位）', 列表: 设置.value.导演.红线, 草稿: 新红线, 占位: '如：不写性暴力', 添加: 加红线, 空文案: '没有红线，完全交给剧本。' },
  { 标题: '保护名单（这些人不会死、不会离开）', 列表: 设置.value.导演.保护角色, 草稿: 新保护角色, 占位: '写角色名，如：Lim', 添加: 加保护角色, 空文案: '名单为空：按上面的档位，谁都可能失败、死亡或离开。' },
]);
function 显示球气泡() {
  if (panelOpen.value) return;
  同步贴球锚点();
  显示气泡(球悬停.value, { x: 贴球锚点.value.x, y: 贴球锚点.value.y });
}
function 藏起球气泡() {
  藏气泡();
}
watch(panelOpen, 开 => {
  if (开) 藏起球气泡();
});

const 玩家纸条 = ref<玩家纸条类型>(读玩家纸条());
const 纸条输入 = ref('');
const 纸条轮数选项 = ref(1);
const 台上 = computed(() => {
  void 玩家纸条.value.暂缓轮数;
  return 台上文本(账本.value, 设置.value, 死亡待决.value);
});
const 平静刚结束 = computed(() => 平静前指令作废(账本.value));
const 指令预览 = computed(() => 台上.value.文本);
const 代码调整 = computed(() => 账本.value.当前指令?.代码调整 ?? []);
type 三账折叠类 = '错位' | '因果债' | '试探' | '诱惑';
interface 三账条目视图 {
  key: string;
  heading: string;
  badges?: { text: string; warn?: boolean }[];
  mutedTags?: string[];
  ddKey: string;
  label: string;
  value: string;
  options: readonly string[];
  onSelect: (st: string) => void;
  onDelete: () => void;
  lines: { text: string; muted?: boolean }[];
  fold?: { kind: 三账折叠类; key: string; clickable: boolean; folded: boolean; revealed: string };
}
interface 三账分节视图 { title: string; items: 三账条目视图[]; }

async function 执行带锁异步(
  busyFlag: { value: boolean },
  任务: () => Promise<void>,
  onError?: (err: unknown) => void,
  onFinally?: () => void,
) {
  if (busyFlag.value) return;
  busyFlag.value = true;
  try {
    await 任务();
  } catch (error) {
    onError?.(error);
  } finally {
    busyFlag.value = false;
    onFinally?.();
  }
}

function 建三账分节<T>(
  title: string,
  list: readonly T[] | undefined,
  mapItem: (item: T) => 三账条目视图,
): 三账分节视图 | null {
  return list?.length ? { title, items: list.map(mapItem) } : null;
}

const 三账分节配置 = computed<三账分节视图[]>(() => {
  const d = 账本.value;
  return [
    建三账分节('认知错位', d.认知错位, c => ({
      key: `${c.谁}::${c.事项}`,
      heading: `${c.谁} · ${c.事项}`,
      ddKey: `错${c.谁}${c.事项}`,
      label: '认知错位状态',
      value: c.状态,
      options: 错位状态列表,
      onSelect: st => 改认知错位状态(c.谁, c.事项, st as 错位状态),
      onDelete: () => 改认知错位状态(c.谁, c.事项, null),
      lines: [
        { text: `误信：${c.误信内容}（凭：${c.让他深信的证据 || '—'}）` },
        { text: `驱使行动：${c.驱使行动 || '—'}`, muted: true },
      ],
      fold: c.真相偏差
        ? { kind: '错位', key: 错位键(c.谁, c.事项), clickable: 错位可点(c.状态, c.真相偏差), folded: 错位折叠中(c.谁, c.事项, c.状态, c.真相偏差), revealed: `真相偏差：${c.真相偏差}` }
        : undefined,
    })),
    建三账分节('因果债（回旋镖）', d.因果债, k => ({
      key: k.名,
      heading: k.名,
      ddKey: `债${k.名}`,
      label: '因果债状态',
      value: k.状态,
      options: 因果债状态列表,
      onSelect: st => 改因果债状态(k.名, st as 因果债状态),
      onDelete: () => 改因果债状态(k.名, null),
      lines: [{ text: `${k.事由}（受害/见证：${k.受害或见证 || '—'}）` }],
      fold: k.反噬方向
        ? { kind: '因果债', key: 因果债键(k.名), clickable: 因果债可点(k.状态, k.反噬方向), folded: 因果债折叠中(k.名, k.状态, k.反噬方向), revealed: `反噬方向：${k.反噬方向}` }
        : undefined,
    })),
    建三账分节('隐秘暴露（怀疑链）', d.隐秘暴露, e => ({
      key: `${e.隐秘事项}::${e.怀疑者}`,
      heading: `${e.怀疑者} → ${e.隐秘事项}`,
      ddKey: `曝${e.怀疑者}${e.隐秘事项}`,
      label: '隐秘暴露阶段',
      value: e.阶段,
      options: 暴露阶段列表,
      onSelect: st => 改隐秘暴露阶段(e.隐秘事项, e.怀疑者, st as 暴露阶段),
      onDelete: () => 改隐秘暴露阶段(e.隐秘事项, e.怀疑者, null),
      lines: [{ text: `破绽（${(e.已暴露破绽 || []).length} 条）：${(e.已暴露破绽 || []).join('；') || '—'}` }],
      fold: e.下一步试探
        ? { kind: '试探', key: 试探键(e.隐秘事项, e.怀疑者), clickable: 试探可点(e.阶段, e.下一步试探), folded: 试探折叠中(e.隐秘事项, e.怀疑者, e.阶段, e.下一步试探), revealed: `下一步试探：${e.下一步试探}` }
        : undefined,
    })),
    建三账分节('灰色同盟 / 利益交换 & 饮鸩止渴', d.诱惑交易, b => {
      const 利益交换 = b.性质 === '利益交换';
      return {
        key: b.名,
        heading: b.名,
        badges: [{ text: b.性质 || '饮鸩止渴' }],
        mutedTags: b.筹码来源 ? [b.筹码来源] : undefined,
        ddKey: `诱${b.名}`,
        label: '诱惑交易状态',
        value: b.状态,
        options: 诱惑状态列表,
        onSelect: st => 改诱惑交易状态(b.名, st as 诱惑状态),
        onDelete: () => 改诱惑交易状态(b.名, null),
        lines: [{ text: `${利益交换 ? '己方所得' : '甜头'}：${b.当下甜头 || '—'}` }],
        fold: b.隐性代价
          ? { kind: '诱惑', key: 诱惑键(b.名), clickable: !利益交换 && 诱惑可点(b.状态, b.隐性代价), folded: !利益交换 && 诱惑折叠中(b.名, b.状态, b.隐性代价), revealed: `${利益交换 ? '交换对价/条件' : '隐性代价'}：${b.隐性代价}` }
          : undefined,
      };
    }),
    建三账分节('局势退路与多方牵制', d.局势退路, s => ({
      key: s.名,
      heading: s.名,
      badges: s.类别 ? [{ text: s.类别 }] : undefined,
      ddKey: `退${s.名}`,
      label: '局势退路状态',
      value: s.状态,
      options: 局势退路状态列表,
      onSelect: st => 改局势退路状态(s.名, st as 局势退路状态),
      onDelete: () => 改局势退路状态(s.名, null),
      lines: [{ text: `${s.涉及方}｜变数/脆弱点：${s.脆弱点或变数 || '—'}` }],
    })),
    建三账分节('势位与威望', d.势位与威望, p => ({
      key: p.名,
      heading: p.名,
      badges: p.层级 ? [{ text: p.层级 }] : undefined,
      ddKey: `势${p.名}`,
      label: '势位状态',
      value: p.状态,
      options: 势位状态列表,
      onSelect: st => 改势位状态(p.名, st as 势位状态),
      onDelete: () => 改势位状态(p.名, null),
      lines: [
        { text: `公开范围：${p.公开范围 || '—'}｜威慑：${p.威慑对象 || '—'}` },
        ...(p.新层级敞口 ? [{ text: `新层级敞口：${p.新层级敞口}`, muted: true }] : []),
      ],
    })),
  ].filter((sec): sec is 三账分节视图 => !!sec);
});
const 三账为空 = computed(() => 三账分节配置.value.length === 0);
const 必演对象 = computed(() => {
  const 必演 = 账本.value.当前指令?.必演;
  return 必演 && 必演 !== '无' ? 必演 : null;
});
const 必演时机文本 = computed(() => {
  const 必演 = 必演对象.value;
  if (!必演) return '';
  const 时机 = 必演.时机 ?? (必演.既成事实 ? '已为真' : '将发生');
  return 必演.命运 ? '命运' : 时机;
});
const 必演若规避 = computed(() => (必演对象.value ? String(必演对象.value.若规避 ?? '').trim() : ''));
const 必演依据 = computed(() => (必演对象.value ? (必演对象.value.依据 ?? null) : null));
const 接管轮数 = computed(() => 设置.value.导演.接管轮数);

const 离线 = ref(读离线状态());
function 同步瞬态() {
  离线.value = 读离线状态();
  玩家纸条.value = 读玩家纸条();
}
watch(更新中, (active, 旧) => {
  离线.value = 读离线状态();
  if (旧 && !active) 同步瞬态();
});
watch(panelOpen, 开 => {
  离线.value = 读离线状态();
  if (开) 同步瞬态();
});
const 待确认剧终 = ref(false);
const 剧终 = computed(() => !!账本.value.已剧终);
const 收官请求 = computed(() => !!账本.value.收官请求);
const 终局步 = computed(() => Math.max(1, Math.min(5, Number(账本.value.终局步) || 1)));
const 接口诊断 = computed(() => 诊断接口配置(设置.value.接口));
const 测试中 = ref(false);
const 测试结果 = ref<测试连接结果 | null>(null);
const 记忆接口诊断 = computed(() => 诊断接口配置(解析记忆接口配置(设置.value)));
const 记忆拉取中 = ref(false);
const 记忆测试中 = ref(false);
const 记忆测试结果 = ref<测试连接结果 | null>(null);
const 记忆状态版本号 = ref(0);
const 记忆状态 = computed<记忆运行状态>(() => {
  void 记忆状态版本号.value;
  void 账本.value.锚点楼层;
  void 账本.value.内置记忆?.length;
  return 读记忆运行状态();
});
function 重置记忆熔断() {
  重置记忆失败状态();
  记忆状态版本号.value += 1;
}
const 补压起始层 = ref(1);
const 补压结束层 = ref(0);
const 补压并发数 = ref(3);
const 补压覆盖已有 = ref(false);
const 补压中 = ref(false);
const 补压状态 = ref<补压进度 | null>(null);
function 快捷填补压区间(模式: '最新' | '窗口前') {
  try {
    const host = useHost();
    const 已有 = 读聊天内置记忆();
    const 已有最大 = 已有.reduce((m, 条) => Math.max(m, Number(条.结束楼层) || 0), 0);
    const 最新AI = 最新AI回复楼层(host);
    const 末层 = 最新AI >= 0 ? 最新AI : Math.max(0, host.chat.lastMessageId());
    const 基准起 = 补压覆盖已有.value ? 1 : Math.max(1, 已有最大 > 0 && 已有最大 < 末层 ? 已有最大 + 1 : 1);
    if (模式 === '窗口前') {
      const 窗口 = Math.max(1, Number(设置.value.导演.读取最近回复数) || 3);
      const ai们 = host.chat.messages(`0-${末层}`, { role: 'assistant' }).filter(m => !m.is_hidden && m.message_id > 0);
      const 窗口前末 = ai们.length > 窗口 ? ai们[ai们.length - 窗口 - 1].message_id : 0;
      补压起始层.value = 补压覆盖已有.value ? 1 : Math.max(1, 已有最大 + 1);
      补压结束层.value = Math.max(补压起始层.value, 窗口前末);
    } else {
      补压起始层.value = 基准起;
      补压结束层.value = Math.max(补压起始层.value, 末层);
    }
  } catch {
    // 忽略
  }
}
watch(
  () => [panelOpen.value, 账本.value.锚点楼层],
  ([开]) => {
    if (开 && 补压结束层.value === 0 && !补压中.value) 快捷填补压区间('最新');
  },
  { immediate: true },
);
const 向量拉取中 = ref(false);
const 向量测试中 = ref(false);
const 向量测试结果 = ref<{ 可用: boolean; 维度?: number; 提示: string } | null>(null);
const 向量缓存数 = ref(0);
const 向量状态版本号 = ref(0);
const 向量状态 = computed<向量运行状态>(() => {
  void 向量状态版本号.value;
  void 账本.value.锚点楼层;
  void 账本.value.内置记忆?.length;
  return 读向量运行状态();
});
function 刷新向量缓存数() {
  void 读向量缓存条数().then(n => {
    向量缓存数.value = n;
  });
}
function 重置向量熔断() {
  重置向量失败状态();
  向量状态版本号.value += 1;
}
watch(
  () => [设置.value.向量接口.启用, 账本.value.内置记忆?.length],
  ([启用]) => {
    if (启用) 刷新向量缓存数();
  },
  { immediate: true },
);
const 指标 = computed(() => 计算判据(账本.value));
const 章起伏 = computed(() => 账本.value.指标?.本章累计?.起伏次数 ?? 0);
const 未付代价 = computed(() => Math.max(0, Number(账本.value.统计?.未付代价) || 0));
function 回收率文本of(判: 判据): string {
  return 判.伏笔回收率异常 ? '>100%?' : 百分比(判.伏笔回收率);
}
const 回收率文本 = computed(() => 回收率文本of(指标.value));
function 百分比(v: number): string {
  return v < 0 ? '样本不足' : `${Math.round(v * 100)}%`;
}
function 执行率计数(明细: { 核验总: number; 核验未执行: number }): string {
  const 总 = Number(明细?.核验总) || 0;
  const 漏 = Number(明细?.核验未执行) || 0;
  return 总 > 0 ? `${总 - 漏}/${总}` : '—';
}
function 张力文本(v: number): string {
  return v < 0 ? '—' : String(v);
}

const 最近提示 = ref<{ type: 'error' | 'warning' | 'success'; message: string; title?: string; time: number } | null>(null);
let 提示回落定时器: ReturnType<typeof setTimeout> | null = null;
function 清提示回落() {
  if (提示回落定时器) {
    clearTimeout(提示回落定时器);
    提示回落定时器 = null;
  }
}
function 清除最近提示() {
  清提示回落();
  最近提示.value = null;
}
const 取消订阅提示 = 订阅提示条状态(事件 => {
  if (!事件) {
    清除最近提示();
    return;
  }
  if (事件.type === 'error' || (事件.type === 'warning' && 最近提示.value?.type !== 'error')) {
    清提示回落();
    最近提示.value = { type: 事件.type, message: 事件.message, title: 事件.title, time: 事件.时间 };
  } else if (事件.type === 'success') {
    清提示回落();
    最近提示.value = { type: 'success', message: 事件.message, title: 事件.title, time: 事件.时间 };
    提示回落定时器 = setTimeout(() => {
      提示回落定时器 = null;
      if (最近提示.value?.type === 'success') 最近提示.value = null;
    }, 2400);
  }
});
watch(
  () => 设置.value.导演.提示条,
  档 => 设提示档位(档),
  { immediate: true },
);
onUnmounted(() => {
  取消订阅提示();
  清提示回落();
});

const 运行状态 = computed(() =>
  计算运行状态({
    已停用: !设置.value.启用导演,
    已剧终: 剧终.value,
    自动暂停: 离线.value.自动暂停,
    连败次数: 离线.value.连败次数,
    单次报错: '',
    最后失败原因: 离线.value.最后失败原因,
    最后失败时间: 离线.value.最后失败时间,
    平静: !!设置.value.导演.平静模式 || 玩家纸条.value.暂缓轮数 > 0,
    平静场数: 账本.value.平静场数 ?? 0,
    自动接管: !!设置.value.导演.自动接管,
    已分析轮数: 账本.value.已分析轮数 ?? 0,
    接管轮数: 接管轮数.value,
    锚点楼层: 账本.value.锚点楼层 ?? -1,
    引擎调用次数: 账本.value.统计?.引擎调用次数 ?? 0,
    编排中: 更新中.value,
  }),
);
const 状态条 = computed(() => 运行状态.value);
const 球状态 = computed(() => 运行状态.value.球态);
const 球反馈 = computed(() => {
  if (球状态.value !== '待命') return '';
  if (最近提示.value?.type === 'warning') return 'warn';
  if (最近提示.value?.type === 'success') return 'ok';
  return '';
});
const 球悬停 = computed(() => {
  const 最后调用 = 账本.value.统计?.最后调用 ?? 0;
  return 球悬停文案(球状态.value, {
    已停用: 运行状态.value.级别 === 'stop',
    最后失败原因: 离线.value.最后失败原因,
    连败次数: 离线.value.连败次数,
    熔断阈值,
    上次节拍: 账本.value.当前指令?.节拍,
    上次成功分钟前: 最后调用 > 0 ? (Date.now() - 最后调用) / 60000 : -1,
    接管轮数: 接管轮数.value,
    已分析轮数: 账本.value.已分析轮数 ?? 0,
    章号: 账本.value.章回?.章号,
    幕号: 账本.value.章回?.当前幕号,
    有必演: 有必演.value,
    平静: !!设置.value.导演.平静模式 || 玩家纸条.value.暂缓轮数 > 0,
    平静场数: 账本.value.平静场数 ?? 0,
  });
});
function 首行(文本: string): string {
  return String(文本 ?? '').split('\n').map(行 => 行.trim()).find(行 => 行 && !行.startsWith('（代码规则）')) ?? '';
}
const 张力弧 = computed(() => Math.max(0, Math.min(10, Number(账本.value.张力?.当前) || 0)) * 10);
const 有必演 = computed(() => {
  if (台上.value.结论.种类 !== '下令') return false;
  if (账本.value.收官请求) return true;
  const 契约 = 账本.value.章回?.契约;
  if (契约 && (契约.义务 ?? []).length > 0) {
    return (契约.义务 ?? []).some(义 => 义.状态 !== '已撤下' && 义.状态 !== '已达成' && !判定达成(义, 账本.value, '').达成);
  }
  const 指令 = 账本.value.当前指令;
  return !!指令 && ((!!指令.必演 && 指令.必演 !== '无') || (指令.前情 ?? []).length > 0);
});
const 到期待办 = computed(() => (设置.value.导演.平静模式 || 玩家纸条.value.暂缓轮数 > 0 ? 取到期伏笔(账本.value) : []));

const 冷启动提示 = computed(() => {
  if (台上.value.结论.原因 === '熔断') return 台上.value.结论.说明;
  switch (状态条.value.级别) {
    case 'stop':
      return '导演已停用，不会生成指令。';
    case 'over':
      return '已剧终，不再生成指令。';
    case 'cold':
      return `冷启动中：${状态条.value.明细}。`;
    case 'calm':
      return `平静中（已 ${账本.value.平静场数 ?? 0} 场）：只记账，不下令 —— 这一段由你写。`;
    case 'off':
    case 'warn':
      return '上次编排没成功，还没有新指令，原因见上方状态条。';
    default:
      return 台上.value.结论.说明 || '这一幕没有要下达的编排。点「重新推进」可以重新编排。';
  }
});
const 冷启动中 = computed(() => 状态条.value.级别 === 'cold' || (状态条.value.级别 === 'stop' && !账本.value.章回 && !账本.value.当前指令));
const 控制台文本 = computed(() => consoleStore.lines.map(l => `[${new Date(l.time).toLocaleTimeString()}] ${l.type} ${l.text}`).join('\n'));
const 标签列表文本 = computed({
  get: () => (设置.value.标签.列表 ?? []).join('\n'),
  set: v => {
    设置.value.标签.列表 = 解析名单(String(v ?? '')).map(规范标签规则项).filter(Boolean);
  },
});
const 标签正则错误 = computed(() => 校验标签规则(设置.value.标签?.列表));
const 世界书排除文本 = computed({
  get: () => (设置.value.导演.世界书排除 ?? []).join('\n'),
  set: v => {
    设置.value.导演.世界书排除 = 解析名单(String(v ?? ''));
  },
});

watch(死亡待决, v => {
  if (v) panelOpen.value = true;
});

const 切主题 = () => { theme.value = theme.value === 'dark' ? 'light' : 'dark'; };
const 切直连 = () => { 重置直连降级(); 拉取中.value = false; };
async function 拉取模型通用(
  忙: { value: boolean },
  取配置: () => Parameters<typeof fetchModelList>[0],
  目标: { 模型: string; 模型列表: string[] },
  日志前缀: string,
  错前缀: string,
  选默认?: (list: string[]) => string,
) {
  忙.value = true;
  try {
    立即保存设置(设置.value);
    const list = await fetchModelList(取配置());
    目标.模型列表 = list;
    if (!目标.模型 && list.length > 0) 目标.模型 = 选默认 ? 选默认(list) : list[0];
  } catch (error) {
    console.warn(`${日志前缀} 获取模型列表失败:`, error);
    toastError(`${错前缀}：${error instanceof Error ? error.message : String(error)}（也可以直接手填模型名）`, '剧情导演');
  } finally {
    忙.value = false;
  }
}
const 拉取模型 = () => 拉取模型通用(拉取中, () => undefined, 设置.value.接口, '[剧情导演]', '拉取模型列表失败');
function 加红线() { const v = 新红线.value.trim(); if (v) 设置.value.导演.红线.push(v); 新红线.value = ''; }
function 加保护角色() { const v = 新保护角色.value.trim(); if (v && !(设置.value.导演.保护角色 ?? []).includes(v)) 设置.value.导演.保护角色.push(v); 新保护角色.value = ''; }
const 跳过本幕 = () => 命令.跳过本幕();
const 手动推进 = () => 重新推进();
function 切换平静模式(暂缓轮数?: Event | number) {
  const 当前 = 设置.value;
  if (!当前.启用导演) return;
  const 暂缓中 = typeof 暂缓轮数 === 'number' ? 暂缓轮数 > 0 : 玩家纸条.value.暂缓轮数 > 0;
  if (当前.导演.平静模式 || !平静前指令作废(账本.value)) {
    sync编剧备忘(账本.value, 当前.导演.注入世界书条目, 当前).catch(error => console.warn('[剧情导演] 重写编剧备忘失败:', error));
  } else if (暂缓中) {
    sync编剧备忘(账本.value, 当前.导演.注入世界书条目, 当前).catch(error => console.warn('[剧情导演] 重写编剧备忘失败:', error));
  }
  renew本幕指令(账本.value, 当前, !!死亡待决.value);
}
function 同步编剧备忘开关() {
  if (设置.value.启用导演) sync编剧备忘(账本.value, 设置.value.导演.注入世界书条目, 设置.value).catch(e => console.warn('[剧情导演] 同步编剧备忘失败:', e));
}
const 切换总开关 = () => 命令.切换总开关();
const 清空 = () => 命令.清空();
const 待确认危险 = ref<'' | '清空' | '清理世界书' | '清除剧终'>('');
async function 确认危险操作() {
  const 做 = 待确认危险.value;
  待确认危险.value = '';
  if (做 === '清空') { if (!更新中.value) 清空(); }
  else if (做 === '清理世界书') await 清理世界书();
  else if (做 === '清除剧终') 清除剧终();
}
async function 清理世界书() {
  try {
    const 扫描 = await 列出导演条目();
    if (!扫描.length) { toastSuccess('世界书里没有导演条目了', '剧情导演'); return; }
    const { 删掉, 疑似 } = await 清空导演条目();
    toastSuccess(`找到 ${扫描.length} 条, 已删除 ${删掉.length} 条: ${删掉.join('、')}`, '剧情导演');
    if (疑似.length) {
      const 前几条 = 疑似.slice(0, 3).map(项 => `${项.书}#${项.条目}`);
      toastWarning(`另有 ${疑似.length} 条疑似旧版命名（${前几条.join('、')}${疑似.length > 3 ? ' 等' : ''}）—— 旧版命名，插件不再自动删，请手动清理`, '剧情导演');
    }
  } catch (error) {
    toastError('清理世界书条目失败: ' + String(error), '剧情导演');
  }
}
const 做死亡抉择 = (项: 死亡抉择) => { if (命令.做死亡抉择(项) === '需二次确认') 待确认剧终.value = true; };
const 待确认结算 = ref(false);
const 待确认落幕 = ref(false);
const 终值 = computed(() => 账本.value.指标?.终值 ?? null);
const 做全书结算 = () => { 待确认结算.value = false; 命令.做全书结算(); };
const 确认剧终 = () => { 待确认剧终.value = false; 待确认落幕.value = false; 命令.确认剧终(); };
const 清除剧终 = () => 命令.清除剧终();
const 恢复自动接管 = () => { 离线.value = 命令.恢复自动接管(); };
const 清空离线计数 = () => { 离线.value = 命令.清空离线计数(); };
const 拉取记忆模型 = () => 拉取模型通用(记忆拉取中, () => { const 配 = 解析记忆接口配置(设置.value); return { 地址: 配.地址, 密钥: 配.密钥, 直连: 配.直连 }; }, 设置.value.记忆接口, '[剧情导演·内置记忆]', '拉取记忆模型失败');
async function 执行测试连接(忙: { value: boolean }, 结果: { value: 测试连接结果 | null }, 覆盖?: () => Partial<typeof 设置.value.接口>, 成功后?: () => void) {
  忙.value = true;
  try {
    立即保存设置(设置.value);
    结果.value = await 测试连接(覆盖?.());
    if (结果.value.可用) 成功后?.();
  } catch (error) {
    结果.value = { 可用: false, 类别: '未知', 提示: error instanceof Error ? error.message : String(error), 探测: [] };
  } finally {
    忙.value = false;
  }
}
const 点击测试记忆连接 = () => 执行测试连接(记忆测试中, 记忆测试结果, () => 解析记忆接口配置(设置.value), 重置记忆熔断);
async function 点击开始补压() {
  await 执行带锁异步(
    补压中,
    async () => {
      立即保存设置(设置.value);
      const host = useHost();
      const 起 = Math.max(0, Math.floor(Number(补压起始层.value) || 0));
      const 止 = Math.max(起, Math.floor(Number(补压结束层.value) || 0));
      const 终 = await 手动补压区间内置记忆({
        host, 设置: 设置.value, chatId: String(host.chat.currentChatId() ?? '').trim(),
        起始楼层: 起, 结束楼层: 止, 覆盖已有: !!补压覆盖已有.value,
        并发数: Math.max(1, Math.min(6, Math.round(Number(补压并发数.value) || 3))),
        主角名: 账本.value.当前视角 || host.persona.name() || undefined,
        读当前记忆: () => { const 聊记 = 读聊天内置记忆(); return 聊记.length > 0 ? 聊记 : (stateStore.data.内置记忆 ?? []); },
        保存记忆: 新全量 => { const 成功 = 写聊天内置记忆(新全量); if (成功) stateStore.data = { ...stateStore.data, 内置记忆: 新全量 }; return 成功; },
        onProgress: 进 => { 补压状态.value = 进; 记忆状态版本号.value += 1; },
      });
      补压状态.value = 终;
      if (终.成功数 > 0) { 刷新向量缓存数(); toastSuccess(终.状态文本, '剧情导演'); }
      else if (终.失败数 > 0) toastWarning(终.状态文本, '剧情导演');
    },
    undefined,
    () => { 记忆状态版本号.value += 1; },
  );
}
const 点击停止补压 = () => 停止手动补压();
const 拉取向量模型 = () => 拉取模型通用(向量拉取中, () => ({ 地址: 向量模型列表基址(设置.value.向量接口.地址), 密钥: 设置.value.向量接口.密钥, 直连: true }), 设置.value.向量接口, '[剧情导演·记忆向量]', '拉取向量模型失败', list => list.find(m => /embed|bge|e5|gte|m3e/i.test(m)) ?? list[0]);
async function 点击测试向量连接() {
  向量测试中.value = true;
  try {
    立即保存设置(设置.value);
    向量测试结果.value = await 测试向量连接(设置.value.向量接口);
    if (向量测试结果.value.可用) { 重置向量熔断(); 刷新向量缓存数(); }
  } catch (error) {
    向量测试结果.value = { 可用: false, 提示: error instanceof Error ? error.message : String(error) };
  } finally {
    向量测试中.value = false;
  }
}
async function 点击清空向量缓存() {
  await 清空向量缓存();
  向量缓存数.value = 0;
  toastSuccess('已清空本地浏览器中的记忆向量缓存（不删任何记忆正文）', '剧情导演');
}
const 点击测试连接 = () => 执行测试连接(测试中, 测试结果);
const 决策测试中 = ref(false);
const 决策测试状态 = ref<决策测试结果 | null>(null);
const 决策密钥数 = computed(() => 解析决策密钥池(设置.value.决策?.密钥).length);
function 重置决策密钥() { 重置决策密钥状态(); toastSuccess('已重置决策密钥冷却状态', '剧情导演'); }
async function 点击测试决策连接() {
  决策测试中.value = true;
  try {
    立即保存设置(设置.value);
    决策测试状态.value = await 测试决策接口(设置.value);
  } catch (error) {
    决策测试状态.value = {
      ok: false,
      总数: Math.max(1, 决策密钥数.value),
      可用数: 0,
      平均耗时ms: 0,
      明细: [{ 序号: 1, 掩码: '', ok: false, 耗时ms: 0, 错误: error instanceof Error ? error.message : String(error) }],
    };
  } finally {
    决策测试中.value = false;
  }
}

const 指令草稿 = ref({ 节拍: '', 必演内容: '', 必演镜头外: false, 必演既成事实: false, 硬性要求: '' });
const 契约草稿 = ref({ 预计场数: 12, 章调: '', 新增引用: '' });
function 义务实时状态(义: 章义务): string {
  if (义.状态 === '已撤下') return '已撤下';
  return 判定达成(义, 账本.value, '').达成 ? '已达成' : '顺延中';
}
function 重置契约草稿() {
  const 契 = 账本.value.章回?.契约;
  契约草稿.value = {
    预计场数: Number(契?.预计场数) || 12,
    章调: String(契?.章调 ?? ''),
    新增引用: '',
  };
}
watch(
  () => 展开集.value.includes('改契约'),
  开 => {
    if (开) 重置契约草稿();
  },
);
function 保存契约草稿() {
  const 改了 = 命令.改章契约({ 预计场数: 契约草稿.value.预计场数, 章调: 契约草稿.value.章调 });
  if (!改了) toastSuccess('没有改动', '剧情导演');
}
function 新增契约义务() {
  const 引用 = 契约草稿.value.新增引用.trim();
  if (!引用) return;
  if (命令.改章契约({ 新增引用: 引用 })) 契约草稿.value.新增引用 = '';
}
const 撤下契约义务 = (引用: string) => 命令.改章契约({ 撤下引用: 引用 });
const 恢复契约义务 = (引用: string) => 命令.改章契约({ 恢复引用: 引用 });

const 新预设名 = ref('');
const 选中预设 = ref('');
const 预设名列表 = computed(() => Object.keys(设置.value.接口预设 ?? {}));
function 保存接口预设() {
  const 名 = 新预设名.value.trim() || 选中预设.value.trim();
  if (!名) {
    toastWarning('请先输入一个预设名称', '剧情导演');
    return;
  }
  const 预设表 = 设置.value.接口预设 ?? (设置.value.接口预设 = {});
  预设表[名] = klona(设置.value.接口);
  选中预设.value = 名;
  新预设名.value = '';
  立即保存设置(设置.value);
  toastSuccess(`已保存接口预设「${名}」`, '剧情导演');
}
function 套用接口预设(名: string) {
  const 项 = 设置.value.接口预设?.[名];
  if (!项) return;
  设置.value.接口 = klona(项);
  选中预设.value = 名;
  重置直连降级();
  立即保存设置(设置.value);
  toastSuccess(`已切换到接口预设「${名}」`, '剧情导演');
}
const 待删预设 = ref('');
const 待确认导入 = ref(false);
function 删除接口预设(名: string) {
  const 预设表 = 设置.value.接口预设;
  待删预设.value = '';
  if (!预设表 || !(名 in 预设表)) return;
  delete 预设表[名];
  if (选中预设.value === 名) 选中预设.value = '';
  删除全局接口预设(名);
  toastSuccess(`已删除接口预设「${名}」`, '剧情导演');
}

const 导入文本 = ref('');
async function 写入剪贴板(文本: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(文本);
    return true;
  } catch {
    try {
      const d = 挂载文档();
      const 区 = d.createElement('textarea');
      区.value = 文本;
      d.body.appendChild(区);
      区.select();
      const 成 = d.execCommand('copy');
      区.remove();
      return !!成;
    } catch {
      return false;
    }
  }
}
async function 导出账本() {
  const 文本 = 导出账本备份文本(账本.value, 读书纲覆盖());
  if (await 写入剪贴板(文本)) {
    toastSuccess('已复制当前聊天账本 JSON 到剪贴板', '剧情导演');
  } else {
    导入文本.value = 文本;
    if (!展开集.value.includes('导入账本')) 切展开('导入账本');
    toastWarning('剪贴板不可用：已把导出的 JSON 填进下方文本框，请手动复制', '剧情导演');
  }
}
function 执行导入账本() {
  待确认导入.value = false;
  const 结果 = 解析账本备份文本(导入文本.value);
  if (!结果.成功) return toastError(`导入失败：${结果.原因}`, '剧情导演');
  const 改前 = klona(账本.value);
  const 新账 = { ...结果.账本, 锚点楼层: 改前.锚点楼层, 处理到楼层: 改前.处理到楼层, 清空层: 改前.清空层 };
  stateStore.data = 新账;
  const 落盘成功 = 提交账本变更(新账, 设置.value, {
    重写备忘: !!设置.value.启用导演 && 设置.value.导演.注入世界书条目,
    重注本幕: !!新账.待决死亡 && !新账.死亡抉择,
  });
  if (!落盘成功) {
    stateStore.data = 改前;
    return toastError('导入落盘失败（请确认当前聊天已有至少一条楼层），已恢复原账本', '剧情导演');
  }
  if (新账.待决死亡 && !新账.死亡抉择) deathStore.markPending(); else deathStore.settle();
  写已剧终(!!新账.已剧终);
  if (结果.书纲覆盖) {
    写书纲覆盖(结果.书纲覆盖);
    书纲覆盖.value = 结果.书纲覆盖;
    stateStore.reload();
  }
  导入文本.value = '';
  if (展开集.value.includes('导入账本')) 切展开('导入账本');
  toastSuccess(结果.说明, '剧情导演');
}
function 重置指令草稿() {
  const 指令 = 账本.value.当前指令;
  const 必演 = 指令?.必演 && 指令.必演 !== '无' ? 指令.必演 : null;
  指令草稿.value = {
    节拍: 指令?.节拍 ?? 节拍列表[0],
    必演内容: 必演?.内容 ?? '',
    必演镜头外: !!必演?.镜头外,
    必演既成事实: !!必演?.既成事实,
    硬性要求: 指令?.硬性要求 ?? '',
  };
}
watch(
  () => 展开集.value.includes('改这一层'),
  开 => {
    if (开) 重置指令草稿();
  },
);
function 保存指令草稿() {
  const 改了 = 命令.改当前指令({
    节拍: 指令草稿.value.节拍,
    硬性要求: 指令草稿.value.硬性要求,
    必演内容: 指令草稿.value.必演内容,
    必演镜头外: 指令草稿.value.必演镜头外,
    必演既成事实: 指令草稿.value.必演既成事实,
  });
  if (!改了) {
    toastSuccess('没有改动', '剧情导演');
    return;
  }
  切展开('改这一层');
}

const 书纲已揭开 = ref(false);
watch(当前页, () => {
  书纲已揭开.value = false;
});
const 书纲覆盖 = ref<书纲覆盖类型>(读书纲覆盖());
watch(
  () => stateStore.data,
  () => {
    书纲覆盖.value = 读书纲覆盖();
    玩家纸条.value = 读玩家纸条();
    打开的下拉.value = '';
    待确认危险.value = '';
    待确认导入.value = false;
    待删预设.value = '';
    待否决.value = '';
    待确认重写书纲.value = false;
    待确认剧终.value = false;
    待确认结算.value = false;
    待确认落幕.value = false;
  },
);
const 快捷纸条意图 = [
  { 标: '推主线伏笔', 文: '近期优先推进主线核心伏笔与当前章回义务，减少无关支线。' },
  { 标: '切B线/关系喘息', 文: '接下来 1~2 幕切到 B 线或重要角色关系喘息，不新开对抗。' },
  { 标: '底层线翻篇升维', 文: '已被主角势位威慑或过时的低层级纠缠直接翻篇收档，把冲突升维到当前层级。' },
  { 标: '严守当前卡基调', 文: '严格贴合本角色卡的世界观时代与叙事基调推进，不要强行发刀或串戏。' },
] as const;
function 填快捷纸条(文: string) {
  纸条输入.value = 文;
}
function 提交玩家纸条() {
  const 文本 = 纸条输入.value.trim();
  if (!文本) {
    toastWarning('请先写一句想跟导演说的话', '剧情导演');
    return;
  }
  const 新: 玩家纸条类型 = { ...读玩家纸条(), 内容: 文本, 剩余轮数: 纸条轮数选项.value };
  if (写玩家纸条(新)) {
    玩家纸条.value = 新;
    纸条输入.value = '';
    toastSuccess(`已递给导演（生效 ${新.剩余轮数} 轮，到期自动清除）`, '剧情导演');
  }
}
function 撤回玩家纸条() {
  const 新: 玩家纸条类型 = { ...读玩家纸条(), 内容: '', 剩余轮数: 0 };
  if (写玩家纸条(新)) {
    玩家纸条.value = 新;
    toastSuccess('已撤回纸条', '剧情导演');
  }
}
function 设暂缓催戏(轮数: number) {
  const 规范轮数 = Math.max(0, Math.round(轮数));
  const 新: 玩家纸条类型 = { ...读玩家纸条(), 暂缓轮数: 规范轮数 };
  if (!写玩家纸条(新)) return;
  玩家纸条.value = 新;
  切换平静模式(规范轮数);
  toastSuccess(新.暂缓轮数 > 0 ? `已暂缓催戏 ${新.暂缓轮数} 轮（只记账不下令，到期自动恢复）` : '已取消暂缓催戏，恢复正常编排', '剧情导演');
}
const 书纲挂靠 = computed(() => 挂靠伏笔(账本.value.书纲 ?? null, [...(账本.value.伏笔 ?? []), ...(账本.value.历史档案?.伏笔 ?? [])]));
const 待否决 = ref('');
const 否决原因 = ref('');
const 待确认重写书纲 = ref(false);
function 存书纲覆盖(改: (覆盖: 书纲覆盖类型) => void) {
  const 新 = 规范化书纲覆盖(JSON.parse(JSON.stringify(读书纲覆盖())));
  改(新);
  if (写书纲覆盖(新)) {
    书纲覆盖.value = 新;
    stateStore.reload();
  }
}
type 书纲顶层字段 = '题材基调' | '核心问题' | '欲望' | 'B线';
function 改书纲顶层字段(字段: 书纲顶层字段, 值: string) {
  存书纲覆盖(覆盖 => {
    覆盖[字段] = 值.trim() || undefined;
  });
}
function 改真相(ID: string, 键: '真相' | '揭晓时机', 值: string) {
  const 文本 = 值.trim();
  if (键 === '真相' && !文本) return;
  存书纲覆盖(覆盖 => {
    覆盖.真相[ID] = { ...(覆盖.真相[ID] ?? {}), [键]: 文本 };
  });
}
function 切锁定(ID: string, 锁: boolean) {
  存书纲覆盖(覆盖 => {
    const 项 = { ...(覆盖.真相[ID] ?? {}) };
    项.锁定 = 锁;
    覆盖.真相[ID] = 项;
  });
}
function 否决真相(ID: string) {
  存书纲覆盖(覆盖 => {
    覆盖.否决[ID] = 否决原因.value.trim();
    delete 覆盖.真相[ID];
  });
  待否决.value = '';
}
function 请求重写书纲() {
  存书纲覆盖(覆盖 => {
    覆盖.请求重写 = true;
  });
  待确认重写书纲.value = false;
}
async function 复制报错() {
  const 尝试段 = (debug.value?.尝试 ?? [])
    .filter((_, __, arr) => arr.length > 1)
    .map(项 => `── 第 ${项.次} 次尝试${项.错误 ? `（失败: ${项.错误}）` : '（通过）'} ──\n${项.原文 || '(这次没拿到输出)'}`);
  const 内容 =
    [debug.value?.error, ...(debug.value?.备注 ?? []), debug.value?.request, debug.value?.response, ...尝试段]
      .filter(Boolean)
      .join('\n\n────────\n\n') || '(无报错)';
  if (await 写入剪贴板(内容)) toastSuccess('已复制，可以直接粘贴给助手', '剧情导演');
  else {
    console.warn('[剧情导演] 复制失败');
    toastError('复制失败：浏览器不允许访问剪贴板。可以在「日志」页手动选中复制。', '剧情导演');
  }
}
</script>

<!-- 2026-11-12 P5 第二批：scoped 样式搬到 悬浮球样式.scss（逐行 diff 为 0，只搬不改）。
     契约 §二B：只搬 style，不动 template、不拆 script —— 那是行为重构，不是搬家。 -->
<style lang="scss" scoped src="./悬浮球样式.scss"></style>
