"use strict";

(() => {
  const atlas = globalThis.RandomMap ??= {};
  const english = Object.freeze({
    "Random Map · 가상 지도 제작소": "Random Map · Map Studio",
    "Random Map 홈": "Random Map home",
    "가상 지도 제작소": "Map Studio",
    "사이트 언어": "Site language",
    "한국어": "Korean",
    "예제": "Examples",
    "제주 한라산": "Hallasan, Jeju",
    "일본 후지산": "Mount Fuji, Japan",
    "후지산": "Mount Fuji",
    "지도 열기": "Open map",
    "높이맵 PNG": "Heightmap PNG",
    "ZIP 묶음": "ZIP bundle",
    "제주 한라산 높이맵 PNG 다운로드": "Download the Hallasan heightmap PNG",
    "제주 한라산 GeoJSON 다운로드": "Download the Hallasan GeoJSON",
    "제주 한라산 높이맵 PNG와 GeoJSON ZIP 다운로드": "Download the Hallasan PNG and GeoJSON ZIP",
    "후지산 높이맵 PNG 다운로드": "Download the Mount Fuji heightmap PNG",
    "후지산 GeoJSON 다운로드": "Download the Mount Fuji GeoJSON",
    "후지산 높이맵 PNG와 GeoJSON ZIP 다운로드": "Download the Mount Fuji PNG and GeoJSON ZIP",
    "불러오기": "Import",
    "내보내기": "Export",
    "작업 파일": "Project",
    "높이맵": "Heightmap",
    "지리 데이터": "Geographic data",
    "높이맵 + GeoJSON": "Heightmap + GeoJSON",
    "현재 지도 이미지": "Map image",
    "16비트 높이맵": "16-bit heightmap",
    "3D 지형 메시": "3D terrain mesh",
    "복셀 지형": "Voxel terrain",
    "지리 데이터·등고선": "Vectors and contours",
    "세계 생성 설정": "World generation settings",
    "지도 설정": "Map settings",
    "작업공간 패널": "Workspace panels",
    "설정": "Settings",
    "지도": "Map",
    "지도 설정 탭": "Map settings sections",
    "일반": "Basic",
    "지형": "Terrain",
    "세부": "Details",
    "데이터": "Data",
    "데이터 설정 탭": "Data settings sections",
    "파일": "Files",
    "좌표": "Coordinates",
    "새 지도": "New map",
    "불러온 지도를 비우고 가상 지도 시작": "Clear the imported map and start a fictional world",
    "새 지도를 시작했습니다.": "Started a new map.",
    "지도 제목": "Map title",
    "자동으로 생성": "Automatically generated",
    "지도 범주": "Map scale",
    "대륙": "Continent",
    "나라": "Country",
    "주·도": "Province",
    "시·군·구": "District",
    "군도": "Archipelago",
    "반도": "Peninsula",
    "고원": "Plateau",
    "지명 스타일": "Place-name style",
    "지명 표기": "Name script",
    "기본 표기": "Default script",
    "히라가나": "Hiragana",
    "병음": "Pinyin",
    "한자": "Kanji / Hanzi",
    "한국어 · Korea": "Korean",
    "일본어 · Japan": "Japanese",
    "중국어 · China": "Chinese",
    "영어 · British Isles": "English (British Isles)",
    "북유럽 · Nordic": "Nordic",
    "프랑스어 · France": "French",
    "이탈리아어 · Mediterranean": "Italian (Mediterranean)",
    "아랍어풍 · Arabia": "Arabic-inspired",
    "일본어": "Japanese",
    "중국어": "Chinese",
    "영어": "English",
    "북유럽": "Nordic",
    "프랑스어": "French",
    "이탈리아어": "Italian",
    "아랍어풍": "Arabic-inspired",
    "지형 유형": "Landform",
    "해수면": "Sea level",
    "기복": "Relief",
    "지형 거칠기": "Roughness",
    "세부 생성 설정": "Advanced generation",
    "지도 크기": "Map dimensions",
    "비워 두면 범주의 기본 크기를 사용합니다.": "Leave blank to use the map scale’s default size.",
    "해저 지형 생성": "Generate seabed relief",
    "지도 가장자리로 이어지는 수역에 해저를 생성합니다.": "Generate seabed relief in water connected to the map edge.",
    "기준 최고 고도": "Maximum elevation",
    "수면 기준": "Water level",
    "행정구역": "Regions",
    "정착지": "Settlements",
    "하천 상한": "Maximum rivers",
    "시드": "Seed",
    "cont, arch, peni, plat 중 하나와 숫자 8자리": "Use cont, arch, peni, or plat followed by eight digits",
    "이전 버전의 지형을 재현하려면 작업 파일을 사용하세요.": "Open the project file to reproduce terrain from older versions.",
    "지도 생성": "Generate map",
    "설정 적용": "Apply settings",
    "새로운 시드로 지도 생성": "Generate a map with a new seed",
    "새 시드": "New seed",
    "실제 지형": "Real terrain",
    "높이맵·좌표 설정": "Heightmap and coordinates",
    "PNG 고도 인코딩": "PNG elevation encoding",
    "자동 · 메타데이터/회색조": "Auto · metadata or grayscale",
    "회색조 · 직접 지정": "Grayscale · manual range",
    "검정 (m)": "Black (m)",
    "흰색 (m)": "White (m)",
    "높이맵 정렬": "Heightmap registration",
    "PNG 메타데이터 또는 GeoJSON 범위": "PNG metadata or GeoJSON bounds",
    "위경도 경계 직접 지정": "Enter geographic bounds",
    "가로·세로 거리 직접 지정": "Enter map width and height",
    "서쪽 경도": "West longitude",
    "동쪽 경도": "East longitude",
    "남쪽 위도": "South latitude",
    "북쪽 위도": "North latitude",
    "가로 (km)": "Width (km)",
    "세로 (km)": "Height (km)",
    "좌표 적용": "Apply coordinates",
    "회색조 PNG에 고도 정보가 없다면 파일을 열기 전에 검정·흰색 값을 지정하세요.": "Set the black and white elevations before importing a grayscale PNG without metadata.",
    "세계 지도": "World map",
    "지도 보기": "Map view",
    "2D 지도": "2D map",
    "3D 지형": "3D terrain",
    "3D 지형 축척": "3D terrain scale",
    "시각적 보기": "Visual relief",
    "원본 보기": "True scale",
    "3D 표시 방식": "3D display",
    "표면 메시": "Surface mesh",
    "복셀 블록": "Voxel blocks",
    "블록 가로 크기 (m)": "Block width (m)",
    "층 높이 (m, 1×)": "Layer height (m at 1×)",
    "블록 크기 적용": "Apply block sizes",
    "지도 레이어": "Map layers",
    "지도 표시 도구": "Map display controls",
    "레이어": "Layers",
    "보기 설정": "View settings",
    "경계": "Borders",
    "지명": "Place names",
    "하천": "Rivers",
    "등고선": "Contours",
    "가상 요소": "Fictional features",
    "색상": "Palette",
    "자연색": "Natural",
    "고도색": "Elevation",
    "양피지": "Parchment",
    "2D 세계 지도. 왼쪽 드래그로 회전, 오른쪽 드래그로 이동, 휠로 확대·축소합니다.": "2D world map. Left-drag to rotate, right-drag to pan, and scroll to zoom.",
    "3D 지형 지도. 왼쪽 드래그로 회전, 오른쪽 드래그로 이동, 휠로 확대·축소합니다.": "3D terrain map. Left-drag to orbit, right-drag to pan, and scroll to zoom.",
    "이 브라우저는 지도 캔버스를 지원하지 않습니다.": "This browser does not support the map canvas.",
    "이 브라우저는 지형 캔버스를 지원하지 않습니다.": "This browser does not support the terrain canvas.",
    "지도 탐색": "Map navigation",
    "북쪽을 위로 정렬하고 전체 지도 맞춤": "Align north up and fit the whole map",
    "확대": "Zoom in",
    "축소": "Zoom out",
    "전체 지도 맞춤": "Fit whole map",
    "클릭하여 지점 탐색": "Select a place on the map",
    "왼쪽 드래그 회전 · 오른쪽 드래그 이동 · 휠 확대·축소": "Left-drag to rotate · Right-drag to pan · Scroll to zoom",
    "화면 크기": "View size",
    "작게": "Small",
    "기본": "Standard",
    "크게": "Large",
    "해상도": "Resolution",
    "기본 · 161 × 113": "Standard · 161 × 113",
    "높음 · 321 × 225": "High · 321 × 225",
    "매우 높음 · 481 × 337": "Very high · 481 × 337",
    "등고선 간격": "Contour interval",
    "수직 배율": "Vertical scale",
    "등고선 굵기": "Contour weight",
    "가는 선": "Thin",
    "보통": "Regular",
    "굵은 선": "Bold",
    "원본 등고선": "Imported contours",
    "지명 추가": "Add place",
    "지형 편집": "Edit terrain",
    "지도 편집 도구": "Map editing tools",
    "편집 도움말": "Editing help",
    "높이 변화": "Elevation change",
    "브러시 반경": "Brush radius",
    "지형 편집 기록": "Terrain edit history",
    "작업 취소": "Undo",
    "다시 실행": "Redo",
    "클릭하거나 Shift + 왼쪽 드래그로 지형을 편집합니다. 드래그 중 높낮이가 바뀌고, 마우스를 놓으면 한 작업으로 적용됩니다. Esc로 취소합니다.": "Click or Shift + left-drag to edit terrain. Elevation changes as you drag. Release to apply one edit, or press Esc to cancel.",
    "새 지명": "Place name",
    "비워 두면 자동 지정": "Leave blank for a default name",
    "지도에서 지명을 놓을 위치를 클릭하세요. Esc로 종료합니다.": "Click the map to place the name. Press Esc to exit.",
    "지도 범례": "Legend",
    "지명 목록": "Places",
    "육지 비율": "Land area",
    "최고 고도": "Highest elevation",
    "지명 분류": "Place categories",
    "구역": "Regions",
    "산봉우리": "Peaks",
    "지리 자료": "Geographic data",
    "지명 검색": "Search places",
    "선택한 지명 정보": "Selected place details",
    "지도 제작소를 사용하려면 JavaScript를 활성화하세요.": "Enable JavaScript to use Map Studio.",

    "수도": "Capital", "도시": "City", "소도시": "Town", "마을": "Village", "봉우리": "Peak", "동네": "Neighborhood",
    "지점": "Point", "가상 지명": "Fictional place", "해안선": "Coastline", "행정경계": "Administrative border", "선": "Line",
    "도로": "Road", "수역": "Water area",
    "바다": "Water", "저지대": "Lowlands", "고지대": "Highlands", "산지": "Mountains", "최고지대": "Highest terrain",
    "초지": "Grassland", "숲": "Forest", "모래·사막": "Sand and desert", "암릉": "Rock", "설원": "Snow",
    "등고선 {height} m": "Contours at {height} m", "{height} m 등고선": "{height} m contour",
    "원본 등고선 {height} m": "Imported contour at {height} m",
    "이전": "Previous", "다음": "Next", "검색 조건과 일치하는 지명이 없습니다.": "No places match your search.",
    "이 지도에는 해당 지명이 없습니다.": "This map has no places in this category.",
    "인구": "Population", "면적": "Area", "고도": "Elevation", "소속 구역": "Region", "지도 좌표": "Map coordinates",
    "{count}명": "{count}", "{count}개": "{count} features",
    "지명 편집": "Edit place name", "등고선 고도 (m)": "Contour elevation (m)", "등고선 적용": "Apply contour",
    "지명 적용": "Apply name", "가상 지명 삭제": "Delete fictional place", "새 지명 {id}": "New place {id}",
    "{name} 지명을 추가했습니다.": "Added {name}.",
    "지명을 입력하세요.": "Enter a place name.", "등고선을 수정했습니다.": "Contour updated.", "지명을 수정했습니다.": "Place name updated.",
    "가상 지명을 최대 128개까지 추가할 수 있습니다.": "You can add up to 128 fictional places.",
    "한 지도에서 지형을 최대 {count}번 수정할 수 있습니다.": "You can make up to {count} terrain edits per map.",
    "브러시 기록이 가득 찼습니다. 마우스를 놓은 뒤 계속 편집하세요.": "This brush stroke has reached its limit. Release the mouse button to continue editing.",
    "육지와 바다가 모두 남도록 변경 폭을 조정했습니다.": "The edit was limited to preserve both land and water.",
    "지형 수정 {count}회 적용": "Terrain edits applied: {count}",
    "지도를 생성할 수 없습니다. 설정을 확인하고 다시 시도하세요.": "Could not generate the map. Check your settings and try again.",
    "지도를 생성했습니다.": "Map generated.", "마지막 지형 수정을 취소했습니다.": "The last terrain edit was undone.",
    "마지막 지형 수정을 다시 실행했습니다.": "The last terrain edit was redone.",
    "제거": "Remove", "{format} 레이어 제거": "Remove {format} layer", "{format} 레이어를 제거했습니다.": "{format} layer removed.",
    "유효한 가로·세로 거리를 입력하세요.": "Enter a valid map width and height.", "지도 좌표를 적용했습니다.": "Map coordinates applied.",
    "작업 파일을 불러왔습니다.": "Project opened.", "PNG 높이맵을 불러왔습니다.": "Heightmap PNG opened.",
    "GeoJSON을 불러왔습니다.": "GeoJSON opened.",
    "GeoJSON을 불러왔습니다. 현재 지도 범위에 표시할 도형이 없습니다.": "GeoJSON opened. There are no features within the current map bounds.",
    "ZIP에서 높이맵과 GeoJSON을 불러왔습니다.": "Heightmap and GeoJSON opened from the ZIP.",
    "예제 파일을 찾을 수 없습니다.": "The example files could not be found.",
    "지원하는 예제 파일 형식이 아닙니다.": "This example file format is unsupported.",
    "{title} 예제를 불러왔습니다.": "Opened the example: {title}.", "{filename} 저장을 시작했습니다.": "Saving {filename}.",
    "예제 파일을 내려받을 수 없습니다.": "The example file could not be downloaded.",
    "파일을 내보냈습니다.": "File exported.", "파일을 저장할 수 없습니다.": "The file could not be saved.",
    "파일을 불러올 수 없습니다. 형식이나 값을 확인하고 다시 시도하세요.": "The file could not be opened. Check its format or values and try again.",

    "ZIP 파일은 45 MiB 이하여야 합니다.": "Use a ZIP file up to 45 MiB.",
    "ZIP 파일을 읽을 수 없습니다.": "The ZIP file could not be read.",
    "ZIP에는 최상위의 PNG 한 개와 GeoJSON 한 개가 있어야 합니다.": "The ZIP must contain one PNG and one GeoJSON file at its root.",
    "암호화, 분할, ZIP64 형식의 ZIP은 지원하지 않습니다.": "Encrypted, split, and ZIP64 archives are unsupported.",
    "이 ZIP의 압축 방식을 지원하지 않습니다.": "This ZIP compression method is unsupported.",
    "이 브라우저에서는 압축된 ZIP을 풀 수 없습니다.": "This browser cannot decompress ZIP entries.",
    "ZIP 안의 PNG는 32 MiB, GeoJSON은 12 MiB 이하여야 합니다.": "ZIP entries are limited to 32 MiB for the PNG and 12 MiB for the GeoJSON.",
    "ZIP에 사용할 수 없는 파일명이 있습니다.": "The ZIP contains an invalid filename.",
    "ZIP 파일이 손상되었거나 무결성 검사를 통과하지 못했습니다.": "The ZIP is damaged or failed the integrity check.",
    "높이맵 PNG의 가로와 세로는 각각 2~4,096픽셀이어야 합니다.": "The heightmap must be 2 to 4,096 pixels on each side.",
    "지원하지 않는 PNG 형식입니다.": "This PNG format is unsupported.",
    "인터레이스가 해제된 PNG로 저장해 주세요.": "Save the PNG without interlacing.",
    "PNG 높이맵 파일을 선택하세요.": "Select a heightmap PNG.",
    "PNG 파일이 잘렸거나 손상되었습니다.": "The PNG is truncated or damaged.",
    "Terrain-RGB와 Terrarium에는 8비트 RGB 색상이 필요합니다.": "Terrain-RGB and Terrarium require 8-bit RGB channels.",
    "고도 범위는 -12,000~12,000m이며 최저 고도가 최고 고도보다 낮아야 합니다.": "Use elevations from -12,000 to 12,000 m, with the minimum below the maximum.",
    "컬러 PNG입니다. Terrain-RGB 또는 Terrarium 형식을 선택하세요.": "Select Terrain-RGB or Terrarium for this color PNG.",
    "이 브라우저에서는 높이맵 PNG 압축을 풀 수 없습니다.": "This browser cannot decompress the heightmap PNG.",
    "높이맵에 사용할 수 있는 고도 값이 없습니다.": "The heightmap contains no usable elevation values.",
    "높이맵 PNG 파일은 32MB 이하여야 합니다.": "Use a heightmap PNG up to 32 MB.",
    "GeoJSON에서 표시할 좌표를 찾을 수 없습니다.": "No coordinates to display were found in this GeoJSON.",
    "GeoJSON 좌표는 WGS84 경도와 위도의 순서여야 합니다.": "GeoJSON coordinates must be in WGS84 longitude, latitude order.",
    "WGS84 경위도(EPSG:4326) GeoJSON을 선택하세요.": "Select a WGS84 (EPSG:4326) GeoJSON.",
    "12 MB 이하의 GeoJSON 파일을 선택하세요.": "Use a GeoJSON file up to 12 MB.",
    "GeoJSON 파일의 JSON 형식을 확인하세요.": "Check the GeoJSON file's JSON format.",
    "GeoJSON의 경위도 범위를 확인하세요.": "Check the GeoJSON bounds.",
    "서쪽·동쪽은 −180~180°, 남쪽·북쪽은 −90~90°이며 각 범위에 폭이 있어야 합니다.": "Use longitudes from −180 to 180° and latitudes from −90 to 90°, with distinct bounds.",
    "작업 파일의 높이맵을 읽을 수 없습니다.": "The heightmap in this project could not be read.",
    "작업 파일은 32 MB 이하여야 합니다.": "Use a project file up to 32 MB.",
    "JSON 작업 파일을 읽을 수 없습니다.": "The project JSON could not be read.",
    "지원하는 Random Map 작업 파일이 아닙니다.": "This Random Map project format is unsupported.",
  });

  const preferenceKey = "random-map-language";
  const bindings = [];
  let language = "ko";

  function translate(key, values) {
    const text = language === "en" && Object.hasOwn(english, key) ? english[key] : key;
    if (!values) return text;
    return text.replace(/\{([a-z]+)\}/gu, (token, name) => Object.hasOwn(values, name) ? values[name] : token);
  }

  function errorMessage(error) {
    const message = error?.message;
    if (typeof message === "string" && (Object.hasOwn(english, message) || (language === "ko" && /[가-힣]/u.test(message)))) {
      return message.slice(0, 180);
    }
    return "파일을 불러올 수 없습니다. 형식이나 값을 확인하고 다시 시도하세요.";
  }

  function apply(value) {
    language = value === "en" ? "en" : "ko";
    document.documentElement.lang = language;
    for (const update of bindings) update();
  }

  function initialize() {
    const title = document.title;
    bindings.push(() => { document.title = translate(title); });
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const text = node.nodeValue;
      const key = text.trim();
      if (!Object.hasOwn(english, key)) continue;
      const start = text.indexOf(key);
      bindings.push(() => { node.nodeValue = text.slice(0, start) + translate(key) + text.slice(start + key.length); });
    }
    for (const node of document.querySelectorAll("[title], [aria-label], [placeholder]")) {
      for (const attr of ["title", "aria-label", "placeholder"]) {
        const key = node.getAttribute(attr);
        if (key && Object.hasOwn(english, key)) bindings.push(() => { node.setAttribute(attr, translate(key)); });
      }
    }
    let stored;
    try { stored = localStorage.getItem(preferenceKey); } catch { /* Preferences are optional for local files. */ }
    apply(stored);
  }

  function setLanguage(value) {
    apply(value);
    try { localStorage.setItem(preferenceKey, language); } catch { /* The current document still changes language. */ }
  }

  function placeName(place, script = "default") {
    const variant = atlas.names?.displayName?.(place, script);
    if (variant && variant !== place.name) return variant;
    return language === "en" && place.nameEn ? place.nameEn : place.name;
  }

  atlas.i18n = { initialize, setLanguage, translate, errorMessage, placeName, get language() { return language; } };
})();
