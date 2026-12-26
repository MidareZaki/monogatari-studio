  /* 世界地图皮肤、地标与图章预设 */
  var WM_SKINS = {
      parchment: {
        name: "羊皮纸古图",
        seaDeep: "#8ea6ac", sea: "#b2c8ca", shoal: "#cfe0da",
        coast: "#e2d7b2", land: "#c7d3a2", land2: "#d8c28d", high: "#b69670", peak: "#eee8da",
        ink: "#4a3826", grid: "rgba(74,56,38,.12)", frame: "#7a5c3e"
      },
      celadon: {
        name: "青瓷水墨",
        seaDeep: "#93b4ae", sea: "#b7d3cc", shoal: "#d6e7e1",
        coast: "#e2ecdd", land: "#c1dbc3", land2: "#9ec2ad", high: "#7d9f8d", peak: "#eff5f1",
        ink: "#243b30", grid: "rgba(36,59,48,.11)", frame: "#3d6b56"
      },
      night: {
        name: "暗夜海图",
        seaDeep: "#09101a", sea: "#111e2e", shoal: "#1b3046",
        coast: "#243544", land: "#2b424d", land2: "#394f59", high: "#4f606a", peak: "#8095aa",
        ink: "#c9d7e8", grid: "rgba(201,215,232,.10)", frame: "#5e7fa3"
      },
      theme: {
        name: "跟随主题",
        seaDeep: "", sea: "", shoal: "", coast: "", land: "", land2: "", high: "", peak: "",
        ink: "", grid: "", frame: ""
      }
    };
  var WM_PIN_TYPES = {
      capital: { label: "王都", ch: "♛" },
      town:    { label: "城镇", ch: "⌂" },
      port:    { label: "港口", ch: "⚓" },
      fort:    { label: "关隘", ch: "⛨" },
      tower:   { label: "高塔", ch: "▲" },
      ruin:    { label: "秘境", ch: "✦" },
      mine:    { label: "矿脉", ch: "◆" },
      camp:    { label: "营地", ch: "⛺" },
      battle:  { label: "战场", ch: "⚔" },
      temple:  { label: "神殿", ch: "✚" }
    };
  var WM_STAMP_TYPES = {
      capital:   "王都",
      castle:    "城邦",
      town:      "集镇",
      village:   "村庄",
      port:      "海港",
      fort:      "要塞",
      temple:    "神殿",
      tower:     "高塔",
      ship:      "帆船",
      ruin:      "古迹",
      farm:      "农庄",
      camp:      "营地",
      mountain:  "山脉",
      forest:    "针叶林",
      broadleaf: "阔叶林",
      volcano:   "火山",
      island:    "岛屿",
      wave:      "海浪",
      whirlpool: "漩涡",
      swamp:     "沼泽"
    };

    var pane = document.createElement("div");
    pane.className = "wm-pane";
