# Random Map

[![Cloudflare에서 Random Map 열기](https://img.shields.io/badge/Cloudflare-Workers-A6470A?style=flat-square&logo=cloudflare&logoColor=white)](https://random-map.jtech-co.workers.dev/)
[![GitHub Pages에서 Random Map 열기](https://img.shields.io/badge/GitHub-Pages-24292F?style=flat-square&logo=github&logoColor=white)](https://protocol314.github.io/Random-Map/)
[![오프라인 실행 안내](https://img.shields.io/badge/Offline-Ready-38614B?style=flat-square)](#시작하기)
[![MIT 라이선스 읽기](https://img.shields.io/badge/License-MIT-265466?style=flat-square)](LICENSE)

TRPG 캠페인과 판타지 소설·만화의 세계를 브라우저에서 지도로 만드는 도구입니다. 시드로 지형과 지명을 생성하고, 실제 지형 자료를 가져와 2D 지도나 3D 메시·복셀로 탐색할 수 있습니다.

![영문 UI에서 영어 지명으로 생성한 Random Map 지도](media/random-map-en.webp)

## 시작하기

폴더 구조를 유지한 채 [index.html](index.html)을 열면 설치나 서버 없이 작동합니다. 기본 언어는 한국어이며 상단에서 **English**로 바꿀 수 있습니다. 화면은 `index.html`, 스타일은 `css/`, 지형 생성·렌더링·파일 처리는 `js/`에 있습니다.

## 지도 조작

작업공간은 한 화면에 맞춰집니다. 좁은 화면에서는 **설정**, **지도**, **지명**을 번갈아 열고, 긴 지명 목록은 목록 안에서 스크롤합니다.

| 작업 | 방법 |
| --- | --- |
| 지도 만들기 | 지도 범주, 지형 유형, 지명 스타일을 고릅니다. **세부**에서 가로·세로 거리를 지정하고, **지형**에서 고도를 조절합니다. 가상 해저 지형은 기본적으로 꺼져 있습니다. |
| 도로·마을·성곽 배치 | 나라·주/도·시/군/구 지도에서 **시설** 탭으로 도로 밀도와 급경사 회피, 정착지 크기, 성 개수와 성곽 크기를 정합니다. 지명 목록에서 정착지를 선택하고 **배치 편집**을 누르면 특정 도로 연결과 정착지 영역·성·성곽을 바꿀 수 있습니다. |
| 탐색하기 | 2D·3D에서 왼쪽 드래그로 회전하고, 오른쪽 드래그로 이동하며, 휠로 확대·축소합니다. 나침반을 누르면 북쪽을 위로 놓고 전체 지도를 캔버스 중앙에 맞춥니다. **레이어**에서 경계·지명·등고선 등을 전환하고, **보기 설정**에서 색상이나 3D 표시 방식을 바꿉니다. |
| 편집하기 | **지형 편집**에서 브러시 반경과 높이 변화를 정합니다. 클릭으로 한 곳을 수정하거나 Shift + 왼쪽 드래그로 지형 변화를 보며 편집합니다. 한 번의 드래그는 통째로 취소·다시 실행할 수 있습니다. **지명 추가**로 지도에 이름을 배치합니다. |
| 가져오기·저장 | 높이맵 PNG와 WGS84 GeoJSON을 개별 파일 또는 ZIP 묶음으로 엽니다. 작업 파일 JSON으로 이어서 편집하고, PNG·GeoJSON·OBJ로 내보냅니다. |

## 실제 지형 예제

**예제** 메뉴에서 제주 한라산과 후지산을 열거나 PNG·GeoJSON·ZIP을 내려받을 수 있습니다.

| 지역 | 예제 파일 | 데이터 출처 |
| --- | --- | --- |
| 제주 본섬과 한라산 | [높이맵](examples/hallasan.png) · [GeoJSON](examples/hallasan.geojson) | [Skadi N33E126](https://s3.amazonaws.com/elevation-tiles-prod/skadi/N33/N33E126.hgt.gz) |
| 후지산 | [높이맵](examples/fuji.png) · [GeoJSON](examples/fuji.geojson) | [Skadi N35E138](https://s3.amazonaws.com/elevation-tiles-prod/skadi/N35/N35E138.hgt.gz) · [일본 국토지리원 정상 표고](https://maps.gsi.go.jp/3d/mountain/mountain.html) |

예제는 USGS SRTM과 NOAA ETOPO1을 포함한 Mapzen Terrain Tiles를 지역별로 잘라 높이맵과 등고선으로 변환한 자료입니다. [공개 데이터](https://registry.opendata.aws/terrain-tiles/) · [출처 및 이용 조건](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)

이전 한국 행정구역 생성기는 [단일 HTML 보관본](legacy/랜덤지도.html)에서 열 수 있습니다. 코드는 [MIT 라이선스](LICENSE)를 따릅니다.
