import type { Book, Data, Entry, Example } from './model.ts'

type DemoRow = [word: string, chapter: string, ipa: string, pos: string, meaning: string, en: string, zh: string, mnemonic?: string]
const rows: DemoRow[] = [
  ['adapt', 'U1R1', 'əˈdæpt', 'v.', '适应；使适合', 'You can adapt your study plan to a busy week.', '你可以调整学习计划，以适应忙碌的一周。', '先记 adapt to，再用它描述新的环境。'],
  ['approach', 'U1R1', 'əˈprəʊtʃ', 'n.', '方法；途径', 'This approach makes long texts easier to read.', '这种方法让长文更容易读懂。'],
  ['assess', 'U1R1', 'əˈses', 'v.', '评估', 'Take a short quiz to assess your progress.', '做个小测验来评估进度。'],
  ['context', 'U1R1', 'ˈkɒntekst', 'n.', '语境；上下文', 'The context helps us understand the phrase.', '语境帮助我们理解这个短语。'],
  ['discipline', 'U1R1', 'ˈdɪsəplɪn', 'n.', '自律', 'A steady routine takes patience and discipline.', '保持稳定的作息需要耐心和自律。'],
  ['evidence', 'U1R1', 'ˈevɪdəns', 'n.', '证据', 'The report gives evidence for its main claim.', '报告为主要观点提供了证据。'],
  ['maintain', 'U1R1', 'meɪnˈteɪn', 'v.', '维持；保持', 'Small habits help you maintain a steady pace.', '小习惯帮助你保持稳定的节奏。', '搭配：maintain a pace。'],
  ['retain', 'U1R1', 'rɪˈteɪn', 'v.', '保留；记住', 'Readers retain more when they recall the main idea.', '主动回想主旨能让读者记住更多。'],
  ['account for', 'U1R2', '', '短语', '占（某个比例）', 'Morning sessions account for half of my study time.', '上午的学习占我学习时间的一半。'],
  ['allocate', 'U1R2', 'ˈæləkeɪt', 'v.', '分配', 'Allocate a little time to revision each week.', '每周分配一点时间用于复习。'],
  ['derive', 'U1R2', 'dɪˈraɪv', 'v.', '获得；源自', 'We can derive useful clues from the title.', '我们可以从标题中获得有用线索。'],
  ['estimate', 'U1R2', 'ˈestɪmeɪt', 'v.', '估计', 'Can you estimate the time this task will take?', '你能估计这项任务需要多久吗？'],
  ['illustrate', 'U1R2', 'ˈɪləstreɪt', 'v.', '举例说明', 'A short story can illustrate the idea.', '一个小故事可以说明这个想法。'],
  ['interpret', 'U1R2', 'ɪnˈtɜːprɪt', 'v.', '解释；理解', 'Two people may interpret the same sentence differently.', '两个人可能对同一句话有不同的理解。'],
  ['notion', 'U1R2', 'ˈnəʊʃən', 'n.', '观念；想法', 'The class discussed a different notion of success.', '全班讨论了另一种关于成功的观念。'],
  ['account for', 'U2R1', '', '短语', '解释；说明……的原因', 'The new information may account for the delay.', '新信息或许能解释延迟的原因。'],
  ['capacity', 'U2R1', 'kəˈpæsəti', 'n.', '容量；容纳能力', 'The hall has a capacity of three hundred people.', '大厅能容纳三百人。'],
  ['contribute', 'U2R1', 'kənˈtrɪbjuːt', 'v.', '作出贡献；促成', 'Good notes contribute to a productive discussion.', '好的笔记有助于讨论富有成效。'],
  ['maintain', 'U2R1', 'meɪnˈteɪn', 'v.', '维修；保养', 'A technician visits the school to maintain the lab equipment.', '一位技术人员到学校保养实验室设备。'],
  ['perceive', 'U2R1', 'pəˈsiːv', 'v.', '察觉；看待', 'We sometimes perceive a small mistake as a major problem.', '我们有时会把小错误看成大问题。'],
  ['relevant', 'U2R1', 'ˈreləvənt', 'adj.', '相关的', 'Underline only the details that are relevant to the question.', '只在与问题相关的细节下面画线。'],
  ['sustain', 'U2R2', 'səˈsteɪn', 'v.', '维持；支撑', 'Regular breaks can help sustain concentration.', '定时休息有助于保持专注。'],
  ['valid', 'U2R2', 'ˈvælɪd', 'adj.', '有效的；有根据的', 'The card is valid until the end of the term.', '这张卡片有效期至学期末。'],
  ['yield', 'U2R2', 'jiːld', 'v.', '产出；产生', 'Repeated practice can yield better results over time.', '反复练习久了能带来更好的结果。'],
]

const authorExample = (en: string, zh: string): Example => ({ en, zh, source: '自编例句' })
export const demoBook: Book = {
  id: 'demo-english',
  title: '大学英语 · 示例词书',
  createdAt: '2026-01-01T00:00:00.000Z',
  demo: true,
  entries: rows.map(([word, chapter, ipa, pos, zh, example, translation, mnemonic], index): Entry => ({
    id: `demo-entry-${index}`, word, chapter, flags: [],
    senses: [{
      id: `demo-sense-${index}`, ipa, pos, zh, en: '', origin: 'book',
      examples: [authorExample(example, translation)], mnemonic: mnemonic ?? '', evidence: [],
    }, ...(word === 'maintain' && chapter === 'U1R1' ? [{
      id: 'demo-maintain-argue', ipa, pos, zh: '坚称；坚持认为', en: '', origin: 'supplement' as const,
      examples: [authorExample('The author maintains that rest is part of effective study.', '作者坚持认为，休息是有效学习的一部分。')],
      mnemonic: '', evidence: [],
    }] : [])],
  })),
}

export const makeInitialData = (): Data => ({ books: [demoBook], events: [], session: null, settings: { mask: false, mnemonics: true } })
