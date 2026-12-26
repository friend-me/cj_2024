// 全图传送点：界面坐标使用百分比，世界坐标使用 Three.js 的 x / z。
// 新增区域时同时补充这里和 zoneName()，地图与真实落点就不会各说各话。
export const TRAVEL_SPOTS = [
  { id: 'trial', index: '01', label: '试炼场', en: 'TRAINING GROUND', hint: '稻草人陪练与技能试用', x: 0, z: 72, yaw: Math.PI, mapX: 50, mapY: 8, tone: '#d6b76d' },
  { id: 'street', index: '02', label: '步行街 · 人间', en: 'HUMAN STREET', hint: '实体商店与二楼自习室', x: 0, z: 40, yaw: Math.PI, mapX: 50, mapY: 27, tone: '#6f9be8' },
  { id: 'study', index: '03', label: '码力王国自习室', en: 'STUDY ROOM', hint: '二楼自习位，每 10 秒产出 RP', area: 'study', mapX: 66, mapY: 32, tone: '#9b8bdd' },
  { id: 'plaza', index: '04', label: '中央广场', en: 'CENTRAL PLAZA', hint: '喷泉、交通枢纽与出生点', x: 0, z: 8, yaw: Math.PI, mapX: 50, mapY: 48, tone: '#58b9b0' },
  { id: 'fairy', index: '05', label: '仙境 · 云栖谷', en: 'CLOUD VALLEY', hint: '相思树、浅潭与野生小动物', x: -43, z: 5, yaw: Math.PI / 2, mapX: 18, mapY: 49, tone: '#c297df' },
  { id: 'magic', index: '06', label: '魔界 · CCF领地', en: 'CCF TERRITORY', hint: '持续扣税与怪物追击，慎入', x: 32, z: 0, yaw: -Math.PI / 2, mapX: 82, mapY: 49, tone: '#df7b86', danger: true },
  { id: 'estate', index: '07', label: '居民小区', en: 'RESIDENTIAL AREA', hint: '角色住宅与串门入口', x: 0, z: -28, yaw: 0, mapX: 50, mapY: 68, tone: '#7db785' },
  { id: 'lake', index: '08', label: '湖畔码头', en: 'LAKESIDE PIER', hint: '游泳、散步与抓生蚝', x: 0, z: -59.5, yaw: 0, mapX: 50, mapY: 88, tone: '#65a9d8' },
];

export function getTravelSpot(id) {
  return TRAVEL_SPOTS.find((s) => s.id === id) || null;
}
