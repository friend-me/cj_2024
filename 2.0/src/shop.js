// In-world shop goods. Each entry becomes a physical display stand inside the
// shop building; pressing E next to it buys directly, without opening a window.
// `effect` decides which existing economy path handles the purchase.

import { SEED_COST, OYSTER_COST } from './systems.js';

const g = (id, name, cost, effect, color, shape, desc) => ({ id, name, cost, effect, color, shape, desc });

export const SHOP_GOODS = {
  '宠物店': [
    g('seed', '神秘种子', SEED_COST, 'seed', 0x8fe06a, 'sphere', '盲盒一颗：种出的瓜球会住进自家生态管，持续产出 RP'),
    g('oysterTicket', '湖畔抓蚝券', OYSTER_COST, 'oyster', 0x7fd6a0, 'octa', '兑换一场抓生蚝小游戏，抓上来的生蚝也能养进生态管'),
    g('petGuide', '瓜球饲养手册', 0, 'info', 0xffc94a, 'box', '小瓜球 50% · 大瓜球 25% · 千年 12.5% · 万年 10.5% · 种子坏了 2%'),
  ],
  '电脑刺身': [
    g('pc', '电脑刺身', 12, 'eat', 0x48dbfb, 'box', '今日刺身：i9-14900K 配内存条，吃完跑得更快'),
    g('pcPlatter', '4090 刺身拼盘', 25, 'eat', 0x9b8cff, 'cylinder', '老板说这份够三个人吃，速度加成照样只给你'),
    g('ram', '单条内存', 6, 'eat', 0x6fe0c0, 'box', '薄切，蘸一点硅脂风味更佳'),
  ],
  '鸡鸭鹅': [
    g('corn', '投喂玉米', 3, 'eat', 0xf7dc6f, 'cone', '鸡会打鸣，鸭会摆尾，鹅会追着你跑'),
    g('birdGuide', '观赏须知', 0, 'info', 0xffb36b, 'box', '观赏免费，投喂自负。请勿在围栏内模仿鹅叫'),
  ],
  '便利店': [
    g('oj', 'OJ 橙汁', 6, 'eat', 0xffa94d, 'cylinder', 'OJ 过后，神清气爽'),
    g('yj', '阴间饮料', 5, 'eat', 0x9b7fe0, 'cylinder', '你敢喝一口……感觉整个人都阴间了'),
    g('water', '矿泉水', 2, 'eat', 0x8fd0ff, 'cylinder', '没什么特别的，就是很解渴'),
  ],
  '鬼包子': [
    g('baozi', '鬼包子', 6, 'eat', 0xff9ff3, 'sphere', '吃了跑得快，据说馅里有看不见的东西'),
    g('ghostCombo', '幽灵套餐', 10, 'eat', 0xd6a8ff, 'sphere', '两个包子加一杯雾，速度加成同样有效'),
    g('studyNote', '二楼自习室指引', 0, 'info', 0x8fe0ff, 'box', '出门左转上外挂楼梯，二楼平台进门就是自习室'),
  ],
  '码力特色小吃': [
    g('kfc', 'KFC 疯狂星期四套餐', 25, 'eat', 0xff6b6b, 'box', '老板娘说：不好吃不要钱——但你还是要付钱'),
    g('ren', '烤全人', 20, 'eat', 0xd98a4a, 'cylinder', '本店招牌，胆小勿点'),
    g('yao', '爆炒腰花', 15, 'eat', 0xffb26b, 'sphere', '火候刚好，吃完身轻如燕'),
    g('hao', '蒜蓉生蚝', 8, 'eat', 0x7fd6a0, 'octa', '湖畔直供，鲜掉眉毛'),
    g('oj', 'OJ（橙汁）', 6, 'eat', 0xffa94d, 'cylinder', '喝完神清气爽'),
    g('yj', '阴间饮料', 5, 'eat', 0x9b7fe0, 'cylinder', '你敢不敢喝一口'),
    g('shi', 'shi（屎）', 1, 'eat', 0x8a6a4a, 'cone', '真的会减速，别问为什么它摆在菜单上'),
  ],
  '潮玩数码': [
    g('gadget', '赛博小摆件', 9, 'eat', 0x48dbfb, 'octa', '会发光，但不会帮你写代码'),
    g('cable', '编织数据线', 4, 'eat', 0x8fe0ff, 'torus', '不打结，是当代最稀有的品质'),
    g('shopNote', '数码柜台说明', 0, 'info', 0xa9c7ff, 'box', '只展示不保修，摔了算你的'),
  ],
};
