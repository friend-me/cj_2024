/**
 * CJ2024 皮肤全览数据源。
 * 2.0 角色皮肤的造型说明取自 2.0/wiki/Characters.md 与 src/characters/skins.js；
 * 1.0 经典配色取自根目录 index.html 的 SKINS 表。
 */

export const CHARACTER_NOTES = {
  qzl: {
    highlights: [
      '头戴小皇冠，刻意做得比大皇冠皮肤更克制。',
      '胸口环绕倾斜约 30° 的大型金色光环，环上写着 RP++，持续旋转。',
      '光环半径远大于躯干与手臂宽度，避免穿模。',
      '大厅 HUD 的角色色点为蓝色。',
    ],
    stage: '主题色为深海蓝 + 金色辉光，法阵、光环与浮尘同步转为 RP++ 的金色。',
  },
  hyz: {
    highlights: [
      '蓝色钟形头盔，正面有 ◎ 圆形徽记与顶部小脊。',
      '左手持银蓝色钳子，待机时钳口缓缓开合。',
      '嘴部是一条简短横线，气质冷静、克制。',
    ],
    stage: '暖橙与钴蓝对撞，橙色边缘光勾出头盔与钳子的轮廓。',
  },
  tsq: {
    highlights: [
      '右脸颊贴着斜向创可贴，左手握宽刃大刀、刀尖拄地。',
      '持刀侧使用独立行走约束：肩部仅约 5° 摆幅，刀具反向补偿肩肘角度。',
      '披风由布料模拟驱动，边缘更软、下摆呈弧形，随移动与风扰摆动。',
      '刀身周期性掠过寒光与星芒。',
    ],
    stage: '暗红舞台配猩红轮廓光，刀身高光由泛光负责发光。',
  },
  czy: {
    highlights: [
      '金黄主体，头顶悬着三股细金线缠绕而成的编织光环。',
      '双臂后方是由随机碎纸片拼成的羽翼，纸片轻微抖动。',
      '移动时脚下带起纸屑，由独立的纸片粒子系统驱动。',
    ],
    stage: '纸片自发光保留原样，展示台灯光单独压至基准的 50%，避免过曝。',
  },
  dl: {
    highlights: [
      '黄色主体，蒙面遮住双眼，后脑有系结。',
      '肩后一条不对称的破披风，随待机与移动轻轻摆动。',
      '草图旁漂浮的道具属于舞台效果，角色本体与展示台均不绘制。',
    ],
    stage: '暗金与赭黄氛围，披风摆动与移动速度联动。',
  },
  chh: {
    highlights: [
      '紫色主体，头顶两只尖耳，咧嘴笑并露出两颗小尖牙。',
      '草图背后的两只大手不绘制。',
      '点睛之笔是 yes / no 的随机抉择。',
    ],
    stage: '专属 speculator.cpp 背景屏，展示随机输出 yes / no 的 C++ 代码；装饰用途，不实际执行。',
  },
  zah: {
    highlights: [
      '近黑色主体，头部、躯干与四肢覆盖深浅不一的长毛，夹杂银灰毛束。',
      '脸部中央是银白色 67 标记，始终跟随头部。',
      '毛束随待机轻微摆动，整体更像长毛生物而非贴标圆球。',
    ],
    stage: '冷灰暗调，银白边缘光把毛束层次从底色里提出来。',
  },
};

/** 1.0 联机版的 11 款经典配色皮肤（材质参数原样保留） */
export const CLASSIC_SKINS = [
  { id: 'default', name: '纯黑 · 新兵', color: '#0A0A0A', metal: 0.06, rough: 0.72, emis: '#000000', ei: 0.0, note: '注册即赠的基础款' },
  { id: 'gold',    name: '鎏金 · 荣光', color: '#FFC93C', metal: 1.0,  rough: 0.18, emis: '#FF9D00', ei: 0.5, note: '金属光泽与暖金自发光' },
  { id: 'silver',  name: '秘银 · 冷月', color: '#DCE3EA', metal: 1.0,  rough: 0.14, emis: '#8FA9CC', ei: 0.4, note: '冷色调高反光的银器' },
  { id: 'crimson', name: '绯红 · 怒涛', color: '#E23B4A', metal: 0.3,  rough: 0.4,  emis: '#B01224', ei: 0.3, note: '带暗红内光的战意配色' },
  { id: 'azure',   name: '湛蓝 · 长空', color: '#2F7BFF', metal: 0.3,  rough: 0.4,  emis: '#1D4FD8', ei: 0.3, note: '品牌蓝的饱和度标杆' },
  { id: 'jade',    name: '苍翠 · 灵犀', color: '#22C55E', metal: 0.3,  rough: 0.4,  emis: '#128C3E', ei: 0.3, note: '清透的翠绿微光' },
  { id: 'violet',  name: '幻紫 · 星尘', color: '#9B4DFF', metal: 0.42, rough: 0.3,  emis: '#6D28D9', ei: 0.45, note: '略带金属感的紫罗兰' },
  { id: 'rainbow', name: '虹彩 · 追光', color: '#FF7AC6', metal: 0.6,  rough: 0.22, emis: '#00E5FF', ei: 0.55, note: '唯一带彩虹流变效果的皮肤', rainbow: true },
  { id: 'void',    name: '虚空 · 归零', color: '#141122', metal: 0.6,  rough: 0.26, emis: '#7C3AED', ei: 0.75, note: '自发光最强的深紫黑' },
  { id: 'frost',   name: '霜白 · 极昼', color: '#F4F8FF', metal: 0.25, rough: 0.3,  emis: '#9FD8FF', ei: 0.35, note: '冰蓝微光的近白色' },
  { id: 'ember',   name: '熔岩 · 赤炎', color: '#FF6A00', metal: 0.35, rough: 0.34, emis: '#FF3D00', ei: 0.6,  note: '炽橙表面与赤红辉光' },
];
