// 游戏清单：以后新增游戏只需在这里加一项即可
// href：游戏在域名下的路径
// multiplayer：是否包含联机模式（联机需要登录；游客只能玩单机）
export const GAMES = [
  {
    id: 'class-teacher',
    name: '班主任模拟器',
    icon: '🎓',
    tagline: '带一个班走完六年或七年，让学生从 F 一路升到 US。',
    tags: ['模拟经营', '随机事件'],
    href: '/class-sim/',
    multiplayer: true,
  },
  {
    id: 'bomb-contest',
    name: 'C++ 炸弹人程序大赛',
    icon: '💣',
    tagline: '写一段类 C++ 代码，让你的炸弹人自己上场打仗。三局两胜。',
    tags: ['编程对战', 'AI'],
    href: '/class-sim/bomb-contest/',
    multiplayer: false,
  },
  {
    id: 'gomoku',
    name: 'C++ 五子棋程序大赛',
    icon: '⚫',
    tagline: '写一段类 C++ 代码，让它替你落子。先连成五子者胜。',
    tags: ['编程对战', '棋类'],
    href: '/class-sim/gomoku/',
    multiplayer: false,
  },
  {
    id: 'racing',
    name: 'C++ 赛车程序大赛',
    icon: '🏎️',
    tagline: '写一段类 C++ 代码，把车开过随机生成的赛道。',
    tags: ['编程对战', '物理模拟'],
    href: '/class-sim/racing/',
    multiplayer: false,
  },
  {
    id: 'metro',
    name: '地铁线路设计器',
    icon: '🚇',
    tagline: '画任意多条线路、任意多个站，站名位置、颜色、花纹全可调，还能用真实城市或中国地图做背景。',
    tags: ['绘图工具', '带存档'],
    href: '/class-sim/metro/',
    multiplayer: false,
  },
];