# 해 질 녘 스키

three.js와 블렌더로 만드는 브라우저 3D 스키 게임.

![트랙](docs/track.png)

## 실행

```bash
npm install
npm run dev
```

- `npm run build`: 배포용 빌드 (`dist/`)
- `npm run build:single`: 모델까지 담은 html 한 개 (`dist-single/index.html`)
- 확인용 주소: `?s=900`은 900m 지점에서 시작, `&freeze`를 붙이면 멈춘 화면

## 모델 다시 만들기

모델은 전부 블렌더 파이썬 스크립트로 만든다. 파이썬 3.13에서:

```bash
pip install bpy==5.3.1
python blender/trees.py
python blender/preview_trees.py
python blender/character.py
python blender/preview_character.py
python blender/props.py
python blender/preview_props.py
```

| 파일 | 내용 | 높이 | 삼각형 |
|---|---|---|---|
| `assets/models/tree_tall.glb` | 크고 뾰족한 침엽수 | 8.2m | 1,397 |
| `assets/models/tree_small.glb` | 작고 통통한 침엽수 | 2.6m | 899 |
| `assets/models/tree_old.glb` | 기울어진 고목 | 5.5m | 1,055 |
| `assets/models/character.glb` | 주인공 (Body, Goggles, Ski_L/R, Pole_L/R) + 뼈 24개 + 동작 12개 | 1.7m | 7,812 |
| `rock_a` `rock_b` | 윗면에 눈 쌓인 바위 | 1.3 / 1.8m | 328 / 508 |
| `log` | 쓰러진 통나무 | 1.1m | 620 |
| `ramp` | 다진 눈 점프대 + 파란 깃발 | 2.7m | 544 |
| `flag_red` `flag_blue` | 코스 깃발 | 1.8m | 192 |
| `fence` | 나무 울타리 한 칸 (3m) | 1.1m | 363 |
| `cabin` | 불 켜진 오두막 | 6.4m | 약 3,900 |
| `snowball_a` `b` `c` | 눈사태용 눈덩이 | 1.2~1.5m | 132~388 |
| `assets/models/lod/*.glb` | 멀리 보이는 나무용 저폴리 버전 | 같음 | 129~227 |

![나무](docs/trees.png)

![주인공](docs/character.png)

캐릭터와 동작을 보려면 `npm run dev` 후 `/viewer.html`을 연다.

![소품](docs/props.png)

### 동작

`blender/actions.py`에 자세를 적으면 `blender/rig.py`가 팔다리(IK)와 목도리(바람 계산)를 풀어 액션으로 굽는다. 전부 제자리 동작이다.

| 반복 | 한 번 | 이어지는 순서 |
|---|---|---|
| `idle` `ski` `tuck` `air` | `jump` `land` `trick_spin` `trick_flip` `crash` `getup` | `ski`→`jump`→`air`→`trick_*`→`air`→`land`→`ski`, `ski`→`crash`→`getup`→`ski` |

`turn_left` `turn_right`는 0.4초 동안 기운 뒤 나머지 구간을 반복하며 버틴다 (`src/character.js`의 `hold`).

![동작](docs/actions.png)

## 코드 구조

- `src/track.js`: 트랙 모양(굽이, 경사, 눈 언덕). 화면과 무관한 순수 함수
- `src/world.js`: 끝없는 눈밭 조각과 나무 배치
- `src/props.js`: 소품 배치와 그리기 (점프대와 오두막 자리는 `track.js`)
- `src/dusk.js`: 하늘, 빛 방향, 안개 색
- `src/mountains.js`: 설산 3겹
- `src/snowfall.js`: 내리는 눈
- `src/models.js`: glb 불러오기
- `src/character.js`: 주인공 불러오기와 동작 이어 재생하기
- `src/viewer.js`: 캐릭터와 동작 보기 화면
- `src/main.js`: 화면 구성, 매 프레임 진행 (`?tour`를 붙이면 구경용 카메라)
- `src/player.js`: 스키 물리 (화면과 무관한 계산만)
- `src/rider.js`: 동작 고르기, 경사에 몸 맞추기, 따라가는 카메라
- `src/spray.js`: 드리프트할 때 튀는 눈가루
- `src/input.js`: 키보드와 터치 버튼

## 진행 상황

- [x] 1. 눈과 나무가 있는 트랙
- [x] 2. 캐릭터 모델링
- [x] 3. 뼈대와 동작
- [x] 4. 배경 소품
- [x] 5. 내려가기
- [ ] 6. 장애물
- [ ] 7. 눈사태
- [ ] 8. 점프와 묘기
- [ ] 9. 마무리

## 조작

![내려가기](docs/ride.png)

| 동작 | 키보드 | 휴대폰, 태블릿 |
|---|---|---|
| 방향 | ← → 또는 A D | 왼쪽 화살표 버튼 |
| 웅크려 가속 | ↓ 또는 S | 웅크리기 버튼 |
| 드리프트 | Z 또는 X (WASD를 쓰면 K)를 누른 채 방향 | 드리프트 버튼을 누른 채 화살표 |

드리프트를 끌면 속도 아래 게이지가 차고, 노랗게 변한 뒤 키를 놓으면 잠깐 튀어 나간다.
