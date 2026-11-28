"use strict";

(() => {
  const atlas = globalThis.RandomMap ??= {};
  const words = (value) => value.split(" ");
  const capitalize = (value) => value[0].toUpperCase() + value.slice(1);
  // The optional third field holds hiragana or tone-marked pinyin.
  const pairs = (value) => words(value).map((pair) => pair.split("/"));

  const eastAsian = (label, roots, stems, suffixes) => ({
    label,
    roots: pairs(roots),
    stems: pairs(stems),
    suffixes: Object.fromEntries(Object.entries(suffixes).map(([type, pair]) => [type, pair.split("/")])),
  });

  const styles = {
    ko: eastAsian("한국어",
      "운/雲 월/月 소/昭 설/雪 수/秀 유/幽 단/丹 비/飛 청/靑 난/蘭 매/梅 자/紫 우/羽 진/珍 예/禮 류/柳 하/霞 연/蓮",
      "솔/松 담/潭 령/嶺 천/泉 로/露 백/柏 해/涯 초/草 모/茂 정/汀 규/葵 주/珠 아/雅 사/沙 경/璟 율/栗 여/麗 월/月",
      { world: "연방/聯邦", region: "주/州", capital: "성/城", city: "시/市", town: "읍/邑", village: "리/里", peak: "산/山", river: "강/江" }),
    ja: eastAsian("일본어",
      "아사/朝/あさ 유키/雪/ゆき 하루/春/はる 쿠모/雲/くも 미도리/緑/みどり 시라/白/しら 마츠/松/まつ 호시/星/ほし 아오/青/あお 쿠라/蔵/くら 후유/冬/ふゆ 나나/七/なな 카에데/楓/かえで 치도리/千鳥/ちどり",
      "사와/沢/さわ 모리/森/もり 카와/川/かわ 하라/原/はら 노/野/の 타니/谷/たに 오카/丘/おか 시마/島/しま 미네/峰/みね 츠키/月/つき 우라/浦/うら 미즈/水/みず 사토/里/さと 카스미/霞/かすみ",
      { world: "열도/列島/れっとう", region: "쿠니/国/くに", capital: "성/城/じょう", city: "시/市/し", town: "마치/町/まち", village: "무라/村/むら", peak: "다케/岳/だけ", river: "가와/川/がわ" }),
    zh: eastAsian("중국어",
      "윈/雲/yún 쉐/雪/xuě 허/鶴/hè 란/蘭/lán 즈/紫/zǐ 위에/月/yuè 위/玉/yù 송/松/sōng 룽/龍/lóng 진/錦/jǐn 페이/飛/fēi 싱/星/xīng 샤/霞/xiá 칭/青/qīng",
      "린/林/lín 위안/原/yuán 닝/寧/níng 치우/丘/qiū 구/谷/gǔ 징/景/jǐng 취안/泉/quán 홍/虹/hóng 란/嵐/lán 푸/浦/pǔ 산/杉/shān 퉁/桐/tóng 즈/枝/zhī 칭/晴/qíng",
      { world: "왕국/王國/wángguó", region: "저우/州/zhōu", capital: "청/城/chéng", city: "스/市/shì", town: "전/鎭/zhèn", village: "춘/村/cūn", peak: "펑/峰/fēng", river: "허/河/hé" }),
    en: {
      label: "영어", roots: words("Alder Amber Ashen Briar Brindle Cinder Elder Ember Fern Flint Frost Hazel Iver Lark Mallow Mere Rowan Silver Thorn Willow"),
      stems: words("barrow beck borough brook burgh cliff dale den fen ford glen hall haven holm hurst mere moor ridge wick wood"),
      pattern: (root, stem, type) => ({
        world: `${root}${stem} Dominion`, region: `${root}${stem} Shire`,
        capital: `${root}${stem} Keep`, peak: `Mount ${root}${stem}`, river: `River ${root}${stem}`,
      })[type] || root + stem,
    },
    nordic: {
      label: "북유럽", roots: words("Alv Ask Bjørk Eik Eld Fjell Frost Gran Høst Is Kald Lys Myr Natt Rav Rim Skog Sol Sten Varg Vest"),
      stems: words("by dal fjord foss gard heim holm hov nes rik rud sund torg vang vik voll øy"),
      pattern: (root, stem, type) => ({
        world: `${root}${stem}rike`, region: `${root}${stem} fylke`,
        capital: `${root}${stem}borg`, peak: `${root}${stem}fjellet`, river: `${root}${stem}elva`,
      })[type] || root + stem,
    },
    fr: {
      label: "프랑스어", roots: words("Aub Belle Brume Clair Épine Étoile Fougère Freine Givre Lune Mésange Mont Nacre Nielle Orme Rosée Saule Val"),
      stems: words("bois cendre champ combe cour étang feuille forêt grève hamel lande loup mare miel mont rive roche terre"),
      pattern: (root, stem, type) => ({
        world: `Pays de ${root}${stem}`, region: `${root}${stem}ois`,
        capital: `${root}${stem}-le-Fort`, peak: `Pic de ${root}${stem}`, river: `Rivière de ${root}${stem}`,
      })[type] || root + stem,
    },
    med: {
      label: "이탈리아어", roots: words("Acqua Alba Argen Bella Bian Caia Cala Cor Luna Mira Nera Nova Oro Rocca Rosa Sera Sol Torre Val Verde Vento"),
      stems: words("bruna canto costa fiore fonte lago lido magna marina monte nera pietra piano ponte rossa serra vela valle verde vita"),
      pattern: (root, stem, type) => ({
        world: `Regno di ${root}${stem}`, region: `Terre di ${root}${stem}`,
        capital: `${root}${stem} Alta`, peak: `Monte ${root}${stem}`, river: `Fiume ${root}${stem}`,
      })[type] || root + stem,
    },
    ar: {
      label: "아랍어풍", roots: words("Amar Barq Dar Fajr Fayr Hilal Jabal Kawkab Layl Matar Miraj Nahar Najm Nur Qamar Raml Rayhan Safa Sama Ward"),
      stems: words("Abyad Akhdar Azraq Badi Dafi Dani Hajar Hamra Jamil Kabir Lazim Maali Mishal Nasim Qasir Sahil Tawil Wafi Zahir"),
      pattern: (root, stem, type) => ({
        world: `Mamlakat ${root} al-${stem}`, region: `Iqlim ${root} al-${stem}`,
        capital: `Qal'at ${root} al-${stem}`, peak: `Jabal ${root} al-${stem}`, river: `Nahr ${root} al-${stem}`,
      })[type] || `${root} al-${stem}`,
    },
  };

  const scopeFormats = {
    ko: {
      continent: { world: "대륙/大陸", region: "국/國" },
      province: { world: "도/道", region: "군/郡", capital: "시/市" },
      district: { world: "군/郡", region: "동/洞", capital: "읍/邑", city: "동/洞", town: "리/里", village: "마을/村" },
    },
    ja: {
      continent: { world: "타이리쿠/大陸/たいりく", region: "코쿠/国/こく" },
      province: { world: "켄/県/けん", region: "군/郡/ぐん", capital: "시/市/し" },
      district: { world: "쿠/区/く", region: "초메/丁目/ちょうめ", capital: "마치/町/まち", city: "마치/町/まち", town: "마치/町/まち", village: "아자/字/あざ" },
    },
    zh: {
      continent: { world: "다루/大陸/dàlù", region: "궈/國/guó" },
      province: { world: "성/省/shěng", region: "셴/縣/xiàn", capital: "스/市/shì" },
      district: { world: "셴/縣/xiàn", region: "제다오/街道/jiēdào", capital: "전/鎭/zhèn", city: "제/街/jiē", town: "전/鎭/zhèn", village: "춘/村/cūn" },
    },
    en: {
      continent: { world: "% Continent", region: "Kingdom of %" },
      province: { world: "% Province", region: "% District", capital: "% City" },
      district: { world: "% District", region: "% Ward", capital: "% Centre", town: "% Green", village: "% End" },
    },
    nordic: {
      continent: { world: "% kontinent", region: "%rike" },
      province: { world: "% fylke", region: "% kommune", capital: "%stad" },
      district: { world: "% kommune", region: "% bydel", capital: "% torg", town: "%tun", village: "%by" },
    },
    fr: {
      continent: { world: "Continent de %", region: "Royaume de %" },
      province: { world: "Province de %", region: "Canton de %", capital: "%-la-Ville" },
      district: { world: "Canton de %", region: "Quartier de %", capital: "%-le-Bourg", town: "%-sur-Rive", village: "Hameau de %" },
    },
    med: {
      continent: { world: "Continente di %", region: "Regno di %" },
      province: { world: "Provincia di %", region: "Comune di %", capital: "Città di %" },
      district: { world: "Comune di %", region: "Quartiere di %", capital: "% Capoluogo", town: "Borgo di %", village: "Frazione di %" },
    },
    ar: {
      continent: { world: "Qarrat %", region: "Mamlakat %" },
      province: { world: "Iqlim %", region: "Qada' %", capital: "Madinat %" },
      district: { world: "Qada' %", region: "Hayy %", capital: "Markaz %", town: "Baladat %", village: "Qaryat %" },
    },
  };

  function rng(text) {
    let state = 2166136261;
    for (const character of text) {
      state = Math.imul(state ^ character.codePointAt(0), 16777619);
    }
    return () => {
      state = (state + 0x6D2B79F5) | 0;
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
    };
  }

  function generate(styleKey, seed, type, id, used, scope) {
    const style = styles[styleKey];
    const scopedFormat = scopeFormats[styleKey][scope]?.[type];
    const usePinyin = styleKey === "zh";
    const random = rng(`${styleKey}|${seed}|${type}|${id}`);
    const pick = (list) => list[Math.floor(random() * list.length)];

    for (let attempt = 0; ; attempt++) {
      const root = pick(style.roots);
      const stem = pick(style.stems);
      let name;
      let nativeName = "";
      let reading = "";
      if (style.pattern) {
        name = scopedFormat?.replace("%", () => style.pattern(root, stem, "base")) ?? style.pattern(root, stem, type);
      } else {
        const [suffix, nativeSuffix, readingSuffix] = scopedFormat ? scopedFormat.split("/") : style.suffixes[type];
        const space = type === "world" ? " " : "";
        name = root[0] + stem[0] + space + suffix;
        nativeName = root[1] + stem[1] + space + nativeSuffix;
        if (readingSuffix) {
          const stemReading = root[2] + stem[2];
          reading = usePinyin ? capitalize(stemReading) + " " + capitalize(readingSuffix) : stemReading + space + readingSuffix;
        }
      }
      if (attempt >= 64) {
        const ordinal = ` ${id + 1}-${attempt - 63}`;
        name += ordinal;
        if (nativeName) nativeName += ordinal;
        if (reading) reading += ordinal;
      }
      if (!used.has(name)) {
        used.add(name);
        const place = { name, nativeName };
        if (reading) place[usePinyin ? "pinyin" : "hiragana"] = reading;
        return place;
      }
    }
  }

  function apply(world, styleKey, seed, scope = world.scope) {
    const key = typeof styleKey === "string" && Object.hasOwn(styles, styleKey) ? styleKey : "ko";
    const scopeKey = typeof scope === "string" && Object.hasOwn(scopeFormats[key], scope) ? scope : "country";
    const used = new Set();
    const title = generate(key, seed, "world", 0, used, scopeKey);
    function setPlaceName(place, type) {
      const variants = generate(key, seed, type, place.id, used, scopeKey);
      if (!variants.hiragana) delete place.hiragana;
      if (!variants.pinyin) delete place.pinyin;
      Object.assign(place, variants);
    }
    for (const region of world.regions) setPlaceName(region, "region");
    for (const settlement of world.settlements) setPlaceName(settlement, settlement.kind);
    for (const peak of world.peaks) setPlaceName(peak, "peak");
    world.riverNames = world.rivers.map((_, id) => generate(key, seed, "river", id, used, scopeKey));
    world.generatedTitle = title;
    return title;
  }

  function displayName(place, script) {
    if (script === "hiragana" && place?.hiragana) return place.hiragana;
    if (script === "pinyin" && place?.pinyin) return place.pinyin;
    if (script === "hanzi" && place?.nativeName) return place.nativeName;
    return place?.name || "";
  }

  atlas.names = {
    labels: Object.freeze(Object.fromEntries(Object.entries(styles).map(([key, style]) => [key, style.label]))),
    apply,
    displayName,
  };
})();
