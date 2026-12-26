  var ENTRY_SCHEMAS = {
    "力量体系": {
      icon: "⚡", color: "#b48ef7", kicker: "POWER SYSTEM",
      sub: "体系规则与代价档案",
      fields: [
        { key: "powerSource", label: "体系来源 / 媒介", placeholder: "如：灵气、魔力回路、神明赐福…" },
        { key: "powerTiers", type: "textarea", rows: 2, label: "等级 / 境界阶梯", placeholder: "每行或箭头列出阶段，如：\n一阶·启灵 → 二阶·凝脉 → 三阶·破境" },
        { key: "powerRule", type: "textarea", rows: 3, label: "核心规则 / 运作机制", placeholder: "详细写清能量运转、共鸣条件或战斗方式…" },
        { key: "powerCost", type: "textarea", rows: 2, label: "代价与禁忌限制", placeholder: "如：过度使用会反噬寿元、失控异化…" }
      ]
    },
    "地理区域": {
      icon: "🗺", color: "#4da885", kicker: "GEOGRAPHY & REALM",
      sub: "风貌、势力与物产档案",
      fields: [
        { key: "geoParent", label: "所属大陆 / 上级区域", placeholder: "如：北境霜原、东海群岛…" },
        { key: "geoClimate", type: "textarea", rows: 2, label: "气候与地貌特征", placeholder: "如：终年积雪、火山峡谷、四季变化与危险地形…" },
        { key: "geoRuler", type: "textarea", rows: 2, label: "控制势力 / 主要住民", placeholder: "如：帝国北境军驻守，原住民为银月精灵…" },
        { key: "geoSpecialty", type: "textarea", rows: 2, label: "特产资源与交通要道", placeholder: "如：秘银矿脉、跨海传送阵、商路枢纽…" }
      ]
    },
    "势力组织": {
      icon: "⚑", color: "#e07b53", kicker: "FACTION & ORDER",
      sub: "立场、架构与外交档案",
      fields: [
        { key: "orgAlign", type: "select", label: "组织立场 / 性质", options: ["", "中立阵营", "守序 / 官方", "隐秘结社", "敌对 / 反派", "商业行会", "学术 / 宗教"], half: true },
        { key: "orgLeader", label: "首领与核心成员", placeholder: "如：现任大导师、三席长老…", half: true },
        { key: "orgBase", type: "textarea", rows: 2, label: "主要驻地与人员规模", placeholder: "如：王都白塔，下辖三个分部，约两千名正式成员…" },
        { key: "orgRelations", type: "textarea", rows: 2, label: "盟友与敌对关系", placeholder: "如：盟友：炼金协会；敌对：暗影议会…" }
      ]
    },
    "关键物品": {
      icon: "❖", color: "#d99b52", kicker: "ARTIFACT & RELIC",
      sub: "形制、能力与流转档案",
      fields: [
        { key: "itemGrade", type: "select", label: "品级 / 类别", options: ["", "普通器物", "精良装备", "稀有遗物", "传世秘宝", "神代造物", "禁忌之物"], half: true },
        { key: "itemOwner", label: "当前持有者 / 下落", placeholder: "如：主角贴身携带 / 封印于王陵", half: true },
        { key: "itemLook", type: "textarea", rows: 2, label: "外观与材质特征", placeholder: "如：暗金纹路、掌心大小的黑曜石八面体…" },
        { key: "itemEffect", type: "textarea", rows: 3, label: "核心能力与使用代价", placeholder: "如：可逆转十秒时间，每次触发消耗一段重要记忆…" }
      ]
    },
    "历史年表": {
      icon: "⏳", color: "#7aa2f7", kicker: "CHRONICLE & ERA",
      sub: "纪元、因果与真相档案",
      fields: [
        { key: "eraTime", label: "纪元 / 发生时间", placeholder: "如：新历 412 年秋 / 第一次大灾变前夕", half: true },
        { key: "eraActors", label: "涉事关键方", placeholder: "如：初代圣女、北方诸侯联军", half: true },
        { key: "eraImpact", type: "textarea", rows: 2, label: "直接后果与历史余波", placeholder: "如：帝国分裂为南北两朝，魔法被列为禁忌…" },
        { key: "eraTruth", type: "textarea", rows: 2, label: "正史记载与隐秘真相", placeholder: "如：史书称天灾，实为高塔献祭引发…" }
      ]
    },
    "名词解释": {
      icon: "📖", color: "#5cb8b2", kicker: "GLOSSARY & TERM",
      sub: "词义、语境与忌讳档案",
      fields: [
        { key: "termKind", label: "词性 / 使用语境", placeholder: "如：黑话俗语、古代官职、学术术语…" },
        { key: "termBrief", type: "textarea", rows: 2, label: "通俗释义", placeholder: "用一两句话说清它是什么意思、在什么场合使用…" },
        { key: "termTaboo", type: "textarea", rows: 2, label: "常见误区 / 忌讳", placeholder: "如：在平民面前提及会招致忌惮…" }
      ]
    }
  };

  var ORG_EMBLEMS = ["⚔", "🛡", "👑", "🌙", "☀", "🐉", "👁", "⚖", "🔥", "🌿"];
  var tierCompareOn = false;

  var ENTRY_TEMPLATES = {
    "力量体系": "【核心法则与来源】\n\n【等级 / 境界划分】\n\n【代价与限制】\n\n【代表人物 / 招式】",
    "地理区域": "【地理风貌与气候】\n\n【所属势力与住民】\n\n【重要地标】\n\n【特产与交通】",
    "势力组织": "【组织宗旨与立场】\n\n【首领与阶层架构】\n\n【主要驻地与规模】\n\n【盟友与敌对关系】",
    "关键物品": "【外观与材质】\n\n【核心能力与用途】\n\n【当前持有者与流转】\n\n【使用代价或禁忌】",
    "历史年表": "【时间 / 纪元】\n\n【关键人物与势力】\n\n【事件起因与经过】\n\n【深远影响】",
    "名词解释": "【词条释义】\n\n【常见误区 / 忌讳】\n\n【关联设定】"
  };

