# 주간 ETF 매매 행동 지시 웹앱 — 개발 지시서

문서명: Weekly Portfolio 신규 개발 명세 / 작성일: 2026-12-04 / 언어: 한국어
개발 환경: Cursor 계열 바이브코딩 도구 / 소스 관리: GitHub / 배포: Vercel.
개발 전제: 빈 저장소와 새 데이터베이스에서 시작하는 신규 웹 애플리케이션. 이 문서가 기능·화면·인증·투자 규칙의 전체 기준이다.
확정 전략: investtime0 + nostoploss2 + stoploss2.

## 0. 개발 에이전트에게 내리는 최우선 지시

이 문서를 실행 가능한 제품 명세로 사용한다. 예쁜 정적 대시보드만 만들지 말고 인증, 영속 원장, 결정론적 전략 엔진, 실제 데이터 연결, 주문 제안, 체결 기록, 운영 상태를 구현한다.

- 이 제품은 사용자가 증권사에서 직접 거래하도록 행동을 지시하는 개인용 도구다. MVP에서 증권사 주문을 자동 전송하지 않는다.
- 매매 판단, 수량, 예산은 타입이 있는 순수 함수와 원장으로 계산한다. LLM에 매수/매도 판단이나 숫자 계산을 맡기지 않는다. AI 요약은 나중에 붙일 수 있으나 원래 결정값을 수정할 수 없다.
- 시장 데이터가 없으면 없다고 표시한다. 실거래 화면에 랜덤 데이터, 과거 백테스트 평가액, 임의 주가를 넣지 않는다.
- 최초 live 계좌 상태는 사용자가 입력한 실제 투자금·보유·현금으로 구성한다. 문서의 2,000만원 예제는 계산 검증용이며 현재 실제 자산으로 자동 입력하지 않는다.
- 매매 비율과 판단 기준은 이 문서의 명시적 규칙만 사용한다. 개발 에이전트가 임의로 최적화하지 않는다.
- 상태 변경은 데이터베이스 트랜잭션·멱등성·감사 로그를 갖춘다. 페이지 새로고침이나 Cron 중복 호출이 주문/체결/신호 단계의 중복 실행을 만들어서는 안 된다.
- 사람에게 필요한 다음 행동을 먼저 보여준다. 세부 지표·계산·로그는 펼쳐 보기로 제공한다.
- 구현상 선택은 이 문서의 기본값으로 진행한다. 외부 서비스 가입·비용·실제 비밀키·계좌 상태는 README의 사용자 설정 단계로 남기고, 비밀값을 소스에 만들지 않는다.
- 아래에서 ‘운영 기본값’으로 지정한 것은 실행·보안 설계다. 전략 자체의 수익률 개선이 검증됐다는 뜻이 아니다.

## 1. 사용자와 목표

사용자는 본업이 있는 자영업자다. 한국시간 매주 월요일 23:30부터 약 30분 동안 사이트를 확인하고, 필요한 거래만 기계적으로 실행한다.

성공 기준:
1. 접속 1분 이내 ‘오늘 실행일인지, 무엇을 몇 주 사고팔지, 왜 그런지, 자금이 충분한지’를 이해한다.
2. 거래가 없으면 ‘오늘 거래 없음’과 다음 확인 시간을 명확히 보여준다.
3. 실제 체결을 기록하면 잔고, 현금, 단계, 다음 지시가 일관되게 갱신된다.
4. 실행하지 못한 지시를 체결된 것으로 오인하지 않는다.
5. 승인된 이메일 이외의 사용자는 비밀번호를 설정·변경하거나 계좌 데이터에 접근할 수 없다.

## 2. 범위와 기술 구성

### 2.1 권장 기본 스택

- Next.js App Router + TypeScript strict. 개발 시작 시 공식 문서로 지원 중인 안정 버전을 확인하고 lockfile로 고정한다.
- Tailwind CSS + shadcn/ui, Recharts 또는 가벼운 동등 차트 라이브러리.
- PostgreSQL(기본 제안: Neon) + Drizzle ORM 및 SQL migrations. 특정 DB 브랜드 종속 코드는 provider 경계 밖으로 퍼뜨리지 않는다.
- 금액·수량 계산: decimal.js 등 Decimal. JS 부동소수점 값을 원장의 최종 금액으로 저장하지 않는다.
- 입력 검증: Zod. 시간대: IANA timezone 지원 라이브러리(Asia/Seoul, America/New_York).
- 인증: 서버 비밀번호 hash 검증 + DB 세션. 메일 서비스/API/SMTP 불필요.
- 테스트: Vitest(엔진/서버), Playwright(UI/E2E), PostgreSQL 통합 테스트.
- GitHub private repository + Pull Request CI + Vercel Preview/Production.
- MVP는 하나의 공유 포트폴리오를 허용 이메일 사용자들이 관리한다. 허용된 이메일마다 같은 권한을 부여하되 모든 변경의 행위자를 기록한다. 사용자별 별도 계좌가 필요한 구조로 확장 가능하게 portfolio_id를 모든 원장에 둔다.

### 2.2 필수 구현과 후순위

필수: 이메일·비밀번호 로그인, 실제 원장 입력/조회, 데이터 품질 검사, 주간 규칙 엔진, 행동 지시, 체결/부분체결/취소, 오늘 리포트, 수익률, 백업/CSV, 오류 안내, 모바일 화면.
후순위: 증권사 읽기 전용 동기화, 푸시 알림, LLM 요약, 세금 계산 상세, 다중 포트폴리오.
자동 주문·레버리지·공매도·옵션·비허용 종목 추천은 MVP 범위 밖이다.

## 3. 화면과 사용자 경험

### 3.1 페이지 구조

/login — 이메일 → 비밀번호 버튼 → 최초 설정 또는 비밀번호 로그인, 재설정 모달
/ — 메인 대시보드
/actions — 이번 실행 회차 지시 및 체결 입력
/portfolio — ETF·묶음 상세
/reports — 일별 리포트와 실행 회차 보고서
/history — 주문 제안/실행/체결/현금 원장
/performance — 수익률·현금 비중·낙폭·연간 평가
/settings — 계좌 초기화, 수수료/수량 단위, 데이터 연결 상태, 전략 버전 읽기
/system — 데이터 신선도·작업 실행·오류·감사 로그(동일 관리자 인증)

### 3.2 메인 대시보드: 우선순위와 내용

A. 최상단 상태 띠
- 모드: 실계좌 / 모의운용 / 과거 백테스트. 시각적으로 명확히 구분.
- 현재 한국시간, 미국 시장 상태, 다음 investtime0 시작/종료 및 휴장 이월 사유.
- 이번 신호 기준일, 주가·환율·계좌 마지막 확인 시간.
- 상태: 실행 가능 / 실행 예정 / 거래 없음 / 체결 입력 필요 / 데이터 확인 필요 / 실행시간 종료.

B. 요약 카드
- 총자산(KRW 기본, USD 전환), 주식 평가액, 투자용 현금.
- 거래 가능 현금과 주문 예약액 별도. 전체 현금 비중 및 목표 30%, 최근 13주 추이.
- 평가 손익 / 실현 손익 / 배당 / 수수료, 총 투자손익.
- 기간 수익률: 당일·이번 주·올해·전체. 각 수익률 분모/기준일 tooltip.
- 최대낙폭과 회복 상태. 실제 계좌 데이터가 시작된 이후만 표시.
- 기존 입출금이 있으면 금액 손익과 TWR을 분리. 환율 포함/달러 기준을 명확히 구분.

C. 오늘의 행동 지시 — 가장 큰 카드
- 일반일: ‘오늘은 정기 실행일이 아닙니다. 다음 실행은 …’. 참고 지표 변동을 주문 신호처럼 표시하지 않는다.
- 실행일: 지시 우선순위, ETF, 매수/매도, 수량, 참고가격 시각, 예상 총액/비용, 잔여 현금, 이유, 묶음 배분.
- 1단계 기존 매도 → 2단계 하락 추가/sub → 3단계 재진입/보충 순서. 완료/미체결 확인 전에는 뒤 단계의 조건부 예산을 확정값으로 보여주지 않는다.
- 수량 복사 / 증권사에서 주문했음 / 체결 입력 / 부분체결 / 주문 취소 / 이번 회차 미실행.
- ‘주문했음’은 체결이 아니다. ‘체결 완료’는 증권사 거래내역 근거를 입력해야 한다.
- 금액 기반 초안에는 ‘참고가격이 바뀌면 수량 재계산’ 표시. 새로고침 후 진행 중 주문 수량을 임의 변경하지 않는다.

D. 현재 포트폴리오 상세 표
ETF | 전략 | 목표 ETF 비중 | 목표 총자산 대비 주식 비중 | 보유 수량 | 실제 평균 취득단가 | 현재가/시각 | 평가액 | 손익 | 실제 비중 | 부족액 | 추세 조건 | 다음 상태.
- 목표 ETF 비중의 합은 100%. 목표 총자산 대비 주식 비중은 이를 70%와 곱한 값. 두 비중을 혼동하지 않는다.
- 평균 취득단가와 전략 기준가는 다르다. 한 ETF에 여러 묶음이 있으므로 ‘기준가 여러 개’ 표시 및 펼쳐 보기.
- 묶음 상세: anchor, 수량, 출처(initial/reentry/topup), 실행한 추가매수·익절 단계, 익절 보호 상태, 손절 상태, sub 진행, 다음 임계값.
- 현재가와 다음 임계값 거리는 참고용이며 주중 장중 알림을 주간 확정 신호로 오인하게 하지 않는다.

E. 오늘의 리포트
- 계좌 요약, 전일 대비 변화, 현금 목표와 차이, 추세 통과/미통과, 오늘 지시 여부, 차단 요인, 다음 확인 시간.
- ‘확정된 지난 주 신호’와 ‘이번 주 중간 참고 데이터’ 분리.
- 시장 뉴스는 필수 아님. 사실 데이터가 없으면 생성하지 않는다. LLM 없이 템플릿으로 모든 필수 보고서 생성 가능해야 한다.

F. 추가 권장 위젯
- 주식/현금 자산 곡선 + 현금 비중 30% 참고선.
- 체결 미확인·계좌 불일치 알림.
- 4주 대기 종료 캘린더.
- 데이터/작업 상태와 마지막 정상 성공 시간.
- 이번 주 예상 체크리스트와 총 주문 수.

### 3.3 UI 원칙

한국어 우선, 모바일 390px부터 데스크톱까지. 밝은 배경·네이비·청록 포인트. 매수/매도/보유는 텍스트·아이콘을 병기해 색상에만 의존하지 않는다. 손익 빨강/파랑은 일관되게 적용. 큰 수치보다 실행할 일을 우선한다. 표는 모바일 카드로 전환하거나 가로 스크롤을 제공. 숫자 우측 정렬, 단위·시각·원화/달러 명시. 로딩·빈 상태·오류·권한 없음 화면 필수.

## 4. 이메일 + 저장 비밀번호 로그인 — 메일 서비스 없음

### 4.1 허용 이메일

Vercel 환경변수 이름은 정확히 `admin_email`이다.

```dotenv
admin_email=owner@example.com,partner@example.com
```

쉼표/세미콜론/개행 분리, trim + lowercase, 전체 이메일 정확히 일치 비교. 빈 값 또는 형식 오류면 모두 거부. 와일드카드·부분 문자열·Gmail 별칭 합치기 금지. 허용 목록은 서버 전용이며 클라이언트 번들/HTML/API 목록에 공개하지 않는다. 허용 목록은 로그인·최초 설정·재설정·모든 보호 API에서 검사한다. 환경변수 변경은 반영된 배포 이후 적용한다.

**이메일은 계정 식별자이며 이메일 주소를 입력했다는 것만으로 소유권이 확인되는 것은 아니다.** 메일 확인을 사용하지 않으므로 최초 설정과 재설정에 아래의 별도 증명을 사용한다. 이 보완은 투자 전략과 무관한 계정 탈취 방지용이다.

### 4.2 로그인 페이지와 상태

초기 화면: 이메일 입력란 → 바로 아래 **‘비밀번호’ 버튼**.
- 이메일 형식 오류: 입력란 아래 안내.
- 버튼 클릭: POST /api/auth/password-step {email} 호출.
- 비허용 이메일: **‘접근 불가입니다.’** 경고창(role=alertdialog). 비밀번호 설정/입력 화면으로 넘어가지 않는다. 브라우저 alert 또는 접근성 있는 공통 경고 모달 사용.
- 허용 + password_hash 없음: **‘최초 로그인입니다. 비밀번호를 설정하세요.’** 모달.
- 허용 + password_hash 있음: 비밀번호 입력창과 ‘로그인’ 버튼 표시.
- 비밀번호 입력창 아래 **‘*비밀번호 재설정’** 버튼 배치. 클릭하면 새 비밀번호 설정 모달이 열린다.
- 이메일을 바꾸면 이전 이메일의 모달·오류·권한 상태를 초기화한다. 느리게 도착한 이전 응답을 새 이메일에 적용하지 않는다.
- ‘비밀번호’ 버튼은 이메일 형식이 맞으면 클릭 가능하며, 클릭 시 서버에서 접근 권한을 확인한다.

서버 응답은 입력한 이메일 하나의 `DENIED / FIRST_SETUP / PASSWORD_REQUIRED` 상태만 반환. 회원 목록이나 password hash를 반환하지 않는다. 이 UX는 개별 이메일의 허용/설정 여부를 노출하므로 endpoint 속도 제한으로 대량 탐색을 억제한다.

### 4.3 최초 비밀번호 설정 모달

필드: 관리자 확인 토큰 / 새 비밀번호 / 새 비밀번호 확인. 제목/설명은 **‘최초 로그인입니다. 비밀번호를 설정하세요.’**, 버튼은 ‘비밀번호 설정’.

관리자는 Vercel 서버 전용 환경변수 `ADMIN_PWTOKEN`에 32바이트 이상 암호학적 난수로 생성한 긴 비밀값을 저장한다(예: 비밀번호 관리자의 랜덤 생성 기능으로 만든 64자리 hex). 문서 예제 문자열을 실제 비밀값으로 쓰지 않는다. 관리자 확인값은 Vercel에서 설정하며, 인증에 외부 메일 서비스는 사용하지 않는다.

- 사용자는 Vercel에 등록한 관리자 확인값을 모달에 직접 입력한다. 서버는 현재 admin_email 허용 여부 → 관리자 토큰 → 새 비밀번호 정책/일치 → 최초 설정 가능 상태를 검사한다.
- `ADMIN_PWTOKEN`은 모든 허용 이메일의 최초 설정·관리자 경로 재설정에 사용할 수 있는 **공유 관리자 비밀키**다. 이메일별 토큰이 아니며 1회 사용/자동 만료/자동 폐기되지 않는다. 성공했다고 환경변수를 지우지 않는다.
- 이 값을 아는 사람은 허용 목록 안의 다른 계정도 설정·재설정할 수 있으므로 관리자만 보관한다. 여러 사용자에게 각자의 비밀번호처럼 배포하지 않는다. 여러 명을 온보딩할 때 관리자가 직접 초기 설정 과정을 지원한다.
- 환경변수는 서버 모듈에서만 읽는다. `NEXT_PUBLIC_` 접두어·next.config 공개 env·HTML·API 응답·번들에 노출하지 않는다. UI에 환경변수 실제 값을 미리 채워 넣지 않는다.
- 입력 필드는 password 타입, POST body로만 HTTPS 전송. URL/query, localStorage, sessionStorage, 로그, 분석도구, 오류 추적 payload에 기록하지 않는다. 제출 후 입력 메모리 초기화.
- 비교 구현: 입력 길이 제한(최대 512 UTF-8 bytes), 빈 값/누락 거부. 입력과 서버 비밀값의 SHA-256 digest를 각각 만든 뒤 고정 길이 상수시간 비교한다. 여기의 digest 비교는 고엔트로피 관리자 비밀값 비교용이며 사용자 비밀번호의 Argon2id 저장을 대체하지 않는다. 입력/환경변수 값을 trim 또는 lowercase 하지 않는다.
- `ADMIN_PWTOKEN`이 없거나 공백/placeholder/정책 미달이면 최초 설정과 관리자 토큰 경로 재설정은 fail closed. 기존 비밀번호 로그인 및 유효한 기존 비밀번호/복구코드를 통한 변경은 별도 기능으로 유지한다. 운영 상태에는 실제 값을 숨기고 ‘관리자 토큰 설정 필요’만 표시한다.
- password_hash가 이미 있는 계정에 setup 요청하면 SETUP_ALREADY_COMPLETED. 관리자 키가 맞아도 setup으로 기존 비밀번호를 덮어쓰지 않는다.
- 사용자 unique 제약과 행 잠금을 사용해 동시 최초 설정 중 하나만 성공한다. 없는 계정의 동시 INSERT 경쟁도 처리한다.
- 설정 성공 뒤 비밀번호는 hash로 저장하고 복구코드를 한 번 표시한다. 저장 확인 후 일반 비밀번호 로그인으로 돌아가며 자동 로그인하지 않는다.
- 감사로그에는 대상 이메일/행위자 또는 요청정보/결과/시각만 기록하고 토큰 원문·digest는 기록하지 않는다.

### 4.4 이후 로그인

이메일 + 비밀번호를 서버에서 검사한다. password_hash는 서버에서만 조회. 잘못된 비밀번호는 ‘이메일 또는 비밀번호를 확인하세요.’ 안내. 존재하지 않는 사용자에 대해서도 미리 생성한 dummy hash 검증을 수행해 불필요한 시간차를 줄인다.

비밀번호 입력은 autocomplete=current-password, 새 비밀번호는 new-password, 붙여넣기/비밀번호 관리자 허용. 보기/숨기기 버튼 제공. 비밀번호에 trim/lowercase/임의 Unicode 정규화를 적용하지 않는다.

### 4.5 비밀번호 재설정 모달

제목 ‘비밀번호 재설정’. 새 비밀번호와 새 비밀번호 확인 두 입력을 제공한다. 다음 중 하나의 본인 확인 방법을 선택한다:

A. ‘기존 비밀번호’: 기존 비밀번호 + 새 비밀번호 + 확인.
B. ‘복구코드’: 미사용 일회용 복구코드 + 새 비밀번호 + 확인.
C. ‘관리자 토큰’: 서버의 `ADMIN_PWTOKEN`과 일치하는 값 + 새 비밀번호 + 확인.

- 모든 방법에서 서버가 대상 이메일의 admin_email 포함 여부를 다시 검사한다. 관리자 토큰이 맞아도 비허용 주소는 거부한다.
- proofType은 CURRENT_PASSWORD / RECOVERY_CODE / ADMIN_TOKEN enum으로 제한. 요청한 하나의 방법만 검증하며 실패 시 다른 방법으로 자동 fallback하지 않는다.
- 새 비밀번호 두 번 입력이나 로그인 세션만으로는 변경할 수 없다. 현재 비밀번호·복구코드·관리자 토큰 중 실제 증명 필요.
- 비밀번호 미설정 계정에 reset을 호출하면 FIRST_SETUP_REQUIRED. 최초 설정 경로로 안내한다.
- 증명 검증과 credential_version 확인, 새 hash 저장, 사용한 복구코드 소비, 모든 복구코드 폐기, 해당 사용자 전체 세션 폐기를 동시성 안전한 트랜잭션으로 처리한다. 로그인과 변경 경쟁에서도 옛 비밀번호로 새 세션이 남지 않게 한다.
- 재설정 성공 시 기존 복구코드는 전부 폐기하고 새 세트를 1회 반환한다. `ADMIN_PWTOKEN` 자체는 소비·폐기되지 않는다.
- ‘비밀번호가 변경되었습니다. 다시 로그인해 주세요.’ 안내 후 재로그인. 자동 로그인하지 않는다.
- 응답 유실로 새 복구코드를 저장 못했으면 새 비밀번호 로그인 + 기존 비밀번호 확인으로 재발급 가능. 재발급 시 이전 복구코드 전부 무효화.
- 관리자 토큰값 조회/변경 API는 만들지 않는다. 변경은 Vercel에서만 한다.

### 4.6 비밀번호와 복구코드 저장

‘저장 비밀번호’는 **평문 저장이 아닌 비밀번호 hash 저장**을 뜻한다. 비밀번호 원문은 DB/로그/분석도구/URL/localStorage에 저장하지 않는다.

- 비밀번호 hash: Argon2id, 기본 최소 memory 19 MiB, iterations 2, parallelism 1. 사용자별 랜덤 salt, 알고리즘/파라미터를 포함한 검증 포맷. 배포 환경 부하 테스트 후 더 강한 값으로 조정 가능. 단순 SHA/MD5 또는 복호화 가능한 암호화로 대체 금지.
- Next.js Node runtime에서 검증하고 native 라이브러리 Vercel 배포 호환성 확인. 검증은 서버만. 동시 hash 작업 수 제한.
- 비밀번호 정책: 15~128자, 공백·한글·긴 passphrase 허용, 임의 대소문자/특수기호 조합 강요 없음, 흔한/유출 비밀번호 차단은 로컬 목록으로 우선 구현. 길이 상한의 Unicode/바이트 처리를 테스트하고 조용한 truncation 금지.
- 복구코드: 최초 설정 또는 재발급 때 각 128-bit 이상 CSPRNG 코드 8개 생성. 입력 편의 하이픈 구분, 원문 1회만 표시·다운로드. 서버는 각 코드 hash만 저장. 코드마다 일회용, 이메일/사용자에 바인딩.
- 복구코드 파일은 사용자가 안전한 곳에 보관하도록 안내. ‘복구코드 저장함’ 확인을 제공하며 저장 후 앱에서 다시 원문 조회 불가.
- 관리자 페이지에 hash나 원문 비밀번호를 표시하지 않는다. 비밀번호 변경 시각만 표시.

### 4.7 시도 제한·세션·권한

- password-step: IP별 분당 20회.
- 로그인: 정규화 이메일별 15분간 실패 5회 후 해당 창 종료까지 제한, IP별 15분간 30회. 이 실패 잠금은 정상 별도 계정복구 수단까지 영구 차단하지 않도록 경로별 정책 분리.
- setup/reset/recovery 검증(ADMIN_PWTOKEN 입력 포함): 이메일별 15분간 5회, IP별 15분간 20회. 제한 초과시 Retry-After. 이메일 문자열 hash 기반 bucket으로 존재하지 않는 계정도 제한.
- 카운터는 PostgreSQL 또는 공유 저장소의 원자적 처리. 서버리스 메모리 Map 금지.
- 무작위 256-bit opaque session token, DB에는 hash. HttpOnly + Secure(배포) + SameSite=Lax + Path=/ + Domain 미설정. 절대 만료 7일, 로그아웃은 서버에서도 폐기.
- 모든 보호 API/Server Action은 세션 + 현재 admin_email + portfolio 권한 검사. 목록 변경이 반영된 배포 후 제거된 이메일의 기존 세션 거부.
- 비밀번호 변경/reset과 로그인 경쟁도 처리: users.credential_version 증가, sessions에 버전 저장, 로그인 발급 직전 버전 재확인. 옛 hash 검증 결과로 변경 이후 새 세션을 발급하지 않는다.
- POST 상태변경은 Origin/Host 검증·CSRF 방어. 인증/개인 API는 private,no-store. 세션 발급 시 token 재생성. 세션·토큰·비밀번호·복구코드 localStorage 금지.
- 페이지 redirect만으로 권한을 처리하지 않는다. 로그인 전 SSR/프리로드에도 계좌 데이터를 넣지 않음. Cron은 별도 운영 인증.
- 계정 등록·변경·로그인 실패·복구를 감사로그에 기록하되 비밀값·hash·전체 요청본문 제외.

### 4.8 관리자 키 운영

키 교체: Vercel에서 새 ADMIN_PWTOKEN 저장 → Production에 재배포 → 이전 값 거부/새 값 허용 검증. 이전 배포 URL이 계속 작동하며 옛 값을 받지 않도록 이전 배포의 접근을 차단/삭제하거나 배포 보호를 적용하고 확인한다. Preview는 별도 DB·별도 관리자 키·허용 목록을 사용하며 운영 키를 복사하지 않는다. 일반적인 키 교체만으로 사용자 비밀번호나 세션이 자동 변경되는 것은 아니다. 키 유출 사고라면 별도 ‘모든 세션 폐기’ 운영 절차와 계정 변경 감사 검토를 수행한다. 구현은 존재하지 않는 자동 비밀값 만료를 주장하지 않는다.

## 5. 확정 전략 설정

```json
{
  "scheduleVersion": "investtime0",
  "strategySetVersion": "weekly-v2.0",
  "timezone": "Asia/Seoul",
  "executionStart": "23:30",
  "executionDurationMinutes": 30,
  "executionWeekday": "MONDAY",
  "initialEquityRatio": "0.50",
  "targetCashRatio": "0.30",
  "weeklyDiscretionaryCap": "0.05",
  "topupCooldownCalendarDays": 28,
  "weights": {
    "VOO": "0.39", "QQQ": "0.17", "MOAT": "0.15",
    "SMH": "0.09", "AIQ": "0.05", "PKB": "0.075", "XLV": "0.075"
  },
  "strategies": {
    "VOO": "nostoploss2", "QQQ": "nostoploss2", "MOAT": "nostoploss2",
    "SMH": "stoploss2", "AIQ": "stoploss2", "PKB": "stoploss2", "XLV": "nostoploss2"
  }
}
```

각 ETF 목표 주식 금액은 A × 0.70 × weight. 초기 매수는 초기 총자금 × 0.50 × weight. 30% 현금 목표는 강제 하한이 아니다. 위험/익절 규칙을 무시하고 억지로 비중을 맞추거나 현금이 30% 미만이라는 이유로 주식을 강제 매도하지 않는다.

## 6. 시간·시장 캘린더·데이터

### 6.1 investtime0

한국시간 월요일 23:30~화요일 00:00 고정. 미국 월요일 휴장이면 같은 주의 다음 미국 거래일에 해당하는 한국시간 밤 23:30~다음 날 00:00으로 이월. ‘월요일이 휴장인지’는 한국 공휴일이 아니라 미국 거래소 캘린더로 판단.

UTC 저장 + 한국/미국 시간대 변환. 한국시간 23:30은 UTC 14:30. 미국 서머타임 여부와 무관하게 KST 시간은 바꾸지 않는다. 현재 주문 가능 여부는 정규장 open/close 캘린더와 비교. 임시 휴장·조기폐장·시장 중단 데이터가 있으면 반영하고 유효 창이 없으면 거래 준비를 중단해 표시한다.

금요일이 미국 휴장이라면 목요일 등 해당 주 마지막 실제 거래일을 신호 기준일로 사용. 월요일 실행 때는 직전 완료된 미국 거래 주간까지만 참조. 거래 주간 식별자는 미국 거래소 현지 날짜 기준. 다음 주 실행일을 결정하는 달력 정보는 미래 가격 정보가 아니다.

### 6.2 신호와 평가 가격 분리

- 신호: 완료된 직전 주 마지막 거래일의 일봉 종가. 50/200일선도 완료 일봉만 사용.
- 진행 중인 이번 주 가격은 주간 상태를 갱신하지 않는다.
- 주문 예산: 실행 시점 참고가격과 실제 현금으로 갱신. 지연 시세는 실행 가능한 가격처럼 표시하지 않는다.
- 체결: 사용자가 입력하거나 향후 읽기 전용 API로 받은 실제 거래가격.
- 평가는 최신 이용 가능한 가격과 timestamp 표시. 평가 데이터가 지연되어도 화면은 열리되 실행 준비는 차단할 수 있다.
- 백테스트의 가정 체결가격과 실제 운용의 체결가격을 구분한다. 실거래는 실제 체결 원장만 사용한다.

### 6.3 데이터 품질 운영 기본값

주간 일봉은 거래소 캘린더상 마지막 완료 거래일까지 누락 없이 있어야 한다. 실행 참고가격은 정규장 시세이며 기본 최대 지연 60초, 실행 직전 계좌 확인은 10분 이내로 설정한다. 더 느린 공급자만 연결되어 있으면 자동 주문안 확정을 차단하고 최신 증권사 가격/현금을 사용자가 시각과 함께 입력하는 수동 검증 경로를 제공한다. 단순 경고 숨기기로 통과시키지 않는다. 환율은 출처/기준일을 표시하고 2영업일 이상 오래되면 원화 성과를 잠정으로 표시하되 USD 매매 판단과 분리한다. 이 기본값들은 settings에서 관리자 변경 가능하며 감사 로그에 남긴다.

### 6.4 데이터 공급자 경계

MarketDataProvider 인터페이스: getDailyBars, getQuotes, getCorporateActions, getExchangeCalendar, getFxRates. 서버에서 호출하고 API키 보호. 시장 데이터 공급자는 실제 계약/키 준비 후 선택한다. 무료 데이터로 실시간 시세나 거래소 캘린더를 보장한다고 쓰지 않는다. 시장 데이터 공급자는 원본 출처와 계약상 제공 범위를 확인한다. 비공식 API 하나만 실거래 지시의 유일한 운영 의존성으로 삼지 않는다.

DB에 원본 출처, exchangeDate, observedAt, fetchedAt, finalized, adjustmentType, revision, qualityStatus 저장. 일봉 결측을 임의 forward-fill해서 MA를 만들지 않는다. 기대 거래일 누락·중복·음수가격·시간대 오류·분할 미반영이면 해당 ETF 신규 신호 보류.

추세 판단용 최소 222개 완료 일봉 필요: 마지막 3일 각각 종가 > SMA50 > SMA200 AND SMA200(t) > SMA200(t-20). 하나라도 부족하면 추세 통과=false, 이유 ‘이력 부족’. 최초 초기화 진입은 예외로 명시.

신호 가격은 분할만 정규화한 가격 계열을 사용하고, 배당으로 소급 조정한 총수익 가격과 혼용하지 않는다. 실제 원장에는 배당 입금·재투자 실제 체결을 별도 기록한다. 과거 adjusted close 기반 복리 근사는 백테스트 모드에만 허용한다.

분할 시 실제 수량×분할비, anchor÷분할비, sub 기준가÷분할비, sub 목표수량×분할비. 같은 이벤트를 두 번 적용하지 않는다. 역분할·소수점 현금정산은 명시적 원장 이벤트로 기록한다.

## 7. 매매 규칙의 완전한 정의

### 7.1 묶음(lot)과 수량

initial/reentry/topup은 독립 묶음을 만든다. 한 ETF 안에 여러 묶음이 공존한다. 평균 취득단가는 회계 지표이며 anchor를 대체하지 않는다. main_add/sub_buy는 해당 묶음 수량에 합산하고 main anchor를 바꾸지 않는다.

단일 진입 주문이 여러 가격에 부분체결되면 주문 종료 시 실제 체결 VWAP을 그 진입 묶음 anchor로 확정한다. 미종료 진입 주문은 후속 전략 실행 보류. 이후 다른 주의 보충 주문은 새 묶음이다. 이미 확정된 anchor는 분할 보정 외 변경 금지.

fractionalShares 설정과 quantityStep을 계좌별로 저장. 주문 가능한 단위로 내림하고, 최소 주문에 못 미치면 이월 사유 표시. 계산 중에는 Decimal 정밀도 유지. 실보유를 초과하는 매도 금지. 전량 주문은 실제 잔여 거래가능 수량 사용.

### 7.2 하락 분할 매수(공통)

r = weeklySignalClose / lot.anchor - 1.
- r <= -0.15: 해당 시점 묶음 수량의 10% 추가, 1회.
- r <= -0.25: 해당 시점 묶음 수량의 25% 추가, 1회.
- 한 번에 두 미실행 기준을 충족하면 -15 다음 -25 순서. Q=100이면 10주 매수 후 110주의 25%=27.5주, 총 137.5주(소수점 허용 가정).
- 마지막 추가 매수 후 main 추가 매수 없음. stoploss2 절반 손절 이후 main 추가 매수 금지.
- 거래가능 현금이 부족하면 해당 주문 전체 보류, 외부자금/차입/임의 부분투입 없음. 이후 회차에서 조건을 다시 판단. 우선 처리 순서는 위험 매도 후 기존 main/sub이며, 부족 시 lot.createdAt·symbol 고정 순으로 결정하고 기록.

### 7.3 부분 익절(공통)

| 수익률 기준 | 해당 시점 묶음 보유 수량 중 매도 |
|---|---:|
| +25% | 10% |
| +35% | 20% |
| +45% | 30% |
| +60% | 40% |

각 1회. 다수 단계 충족 시 낮은 단계부터 순차 계산. 100주에서 모두 적용하면 30.24주 잔존. 전량 매도 신호가 있으면 부분 익절을 따로 중복 실행하지 않는다.

### 7.4 잔여 전량 익절 상태 기계

| 단계 | 준비 도달 | 상승 확인 | 확인 전 보호선 | 확인 후 보호선 | 다음 단계 |
|---|---:|---:|---:|---:|---:|
| 1 | +100% | +105% | +95% | +100% | +130% |
| 2 | +130% | +135% | +125% | +130% | +150% |
| 3 | +150% | +155% | +145% | +150% | +175% |
| 4 | +175% | +180% | +170% | +175% | +200% 전량 |

상태: IDLE, ARMED_1..4, CONFIRMED_1..4, EXIT_SIGNALLED, CLOSED.

1. 직전 확정 상태의 보호선이 있고 이번 주 종가 수익률이 그 보호선 이하라면 전량 매도 신호.
2. +200% 이상이면 전량 매도 신호.
3. 그 외 이번 종가가 통과한 가장 높은 준비 단계로 이동. 상위 단계가 하위 단계 보호선을 대체한다.
4. 현재 단계의 상승 확인선 이상이면 CONFIRMED.
5. 신호 발생 가격에 체결됐다고 가정하지 않는다. 실제 다음 실행 회차 체결로 처리.
6. 한 주 고가가 확인선을 넘어도 주간 마지막 종가가 넘지 못하면 상승 확인 아님. 주중 경로 추정 금지.
7. IDLE에서 주간 종가 +160%면 ARMED_3를 거쳐 CONFIRMED_3. 다음 주 +150% 이하에 전량 신호. +130% 도달은 단계 상향이며 즉시 매도 신호가 아니다.
8. 단계 확인은 시장 이벤트, 매도 완료는 체결 이벤트. 신호 확정으로 수량을 0으로 만들지 않는다.

### 7.5 stoploss2만의 손절

- 마지막(-25%) main 추가 매수가 실제 완료됐거나 이미 절반 손절 상태일 때 손절 평가.
- r <= -40%면 잔여 전량 우선. 그렇지 않고 아직 절반 손절하지 않았으며 r <= -30%면 당시 잔여 수량 50% 매도.
- 손절률은 평균 매입단가가 아니라 main anchor 대비. 주간 신호라 실제 손실은 기준보다 커질 수 있다.
- 손절 조건 이전에 하락 신호가 여러 단계 걸렸다면 main 추가 매수 완료 및 다음 주 신호 순서를 그대로 따른다. 장중 또는 개장 갭에 의한 별도 즉시 손절은 적용하지 않는다.
- nostoploss2에는 가격 손절 없음.

### 7.6 sub 복원

절반 손절의 실제 매도 수량을 subTargetQty로 고정(분할 시 보정). 최초 30%, 다음 30%, 마지막 40%를 기존 묶음에 복원한다.
- 첫 30%: 주간 추세 조건 통과.
- 두 번째 30%: 추세 통과 AND 주간 종가 >= 첫 sub 매수가×1.05.
- 마지막 40%: 추세 통과 AND 주간 종가 >= 첫 sub 매수가×1.10.
- 한 실행 회차에 sub 최대 한 단계. main anchor는 유지. 별도 독립 stoploss 사이클로 만들지 않는다.
- 절반 손절 이후 해당 묶음에 다른 매도가 발생하면 미완료 sub 취소. 복원 후 절반 손절을 반복하지 않음. -40% 전량 손절은 유지.
- 이 예산은 주간 신규 5% 한도 밖이나 사용 가능한 현금 한도 안이다.

### 7.7 현금 30% 목표와 재진입/보충 예산

기존 매도 체결·main/sub 매수 예산 반영 후:
A = 전체 투자자산(실보유 주식 평가 + 투자용 현금, USD 기준)
C = 현금(총액). 주문에 예약된 현금·출금보류금·거래 불가능 미결제 대금은 가용현금에서 제외.
V_i = ETF i 실제 주식 평가액
D_i = max(0, 0.70 × A × w_i - V_i)
B = min(0.05 × A, max(0, C - 0.30 × A), 가용현금)

기존 main/sub 미체결 주문이 남아 있으면 예약 예산을 먼저 차감. 계산 화면에는 계획상 예상과 체결 후 확정을 분리. 이번 회차 최초 비중 조절 예산 B와 A를 고정해 저장하며 새로고침·재계산으로 5% 한도를 리셋하지 않는다. 동일 회차 누적 신규 매수 체결액+예약액(비용 포함)은 고정 cap 이하. 자산 하락/현금 감소 시 잔여 예산은 줄일 수 있지만 늘려 새 한도를 만들지 않는다.

eligible 조건:
- 추세 통과, D_i>0, 정상 데이터.
- 해당 실행 회차에 ETF 매도 신호가 있으면 신규 재진입·보충 금지.
- 실보유 0이면 reentry: 4주 익절 대기 미적용. 단 같은 회차 매도 금지는 적용.
- 실보유 >0이면 topup: ETF의 마지막 익절 실제 체결 이후 28일 경과 필요. 전량 매도까지 기다리지 않아도 가능.
- 마지막 익절은 해당 ETF의 어느 묶음에서라도 발생한 실제 이익매도. 부분체결이면 가장 최근 체결 시각을 기준으로 대기 갱신.

E = eligible의 집합, S = min(B, sum(D_i for i in E)). E가 비면 0.
ETF i에 비용 포함 S×D_i/sum(D) 배분. 수량 내림 후 잔액은 현금으로 둔다. 같은 회차에서 남은 한도와 새 견적을 확인한 명시적 수정 없이 다른 종목에 자동 재분배하지 않는다.

포트폴리오 현금은 공동 풀로 관리한다. 위 부족액 기반 매수가 비중 조절 역할을 한다. 재진입과 비중 보충에는 이 절의 예산 공식을 적용하며, 별도의 ETF별 현금 고정 투입률이나 정기 강제 매도를 적용하지 않는다.

### 7.8 동일 ETF 안의 서로 다른 묶음 충돌

신규 topup/reentry와 매도가 충돌하면 매도 우선, 신규 매수 없음. 기존 main/sub와 다른 묶음의 매도는 모두 정당할 수 있다. 매도 후 main/sub를 각각 수행하고 각 거래의 실제 비용을 기록한다.

MVP에서는 서로 반대인 실제 주문을 하나의 순주문으로 가상 체결 처리하지 않는다. 사용자에게 ‘동일 ETF의 다른 묶음 지시’라고 설명하고 매도 체결 후 기존 매수 주문을 별도 제시한다. 같은 방향·같은 ETF·같은 회차의 주문만 합산할 수 있다. 반대 주문 상쇄는 추후 별도 정책과 회계 검증 후 지원한다.

## 8. 실행 워크플로와 실패 처리

### 8.1 Signal ≠ Order ≠ Fill

SignalSnapshot(주간 확정 판단) → ActionPlan(회차별 주문안) → PlannedOrder(사용자 실행 대상) → Fill(실제 체결) → LedgerEvent/LotState.

전략 상태는 두 종류로 나눈다:
- 시장 확인 상태(익절 준비/상승 확인): 주간 신호별 1회 업데이트.
- 매매 완료 상태(main 추가·부분 익절·손절·sub 완료): 체결로만 업데이트.

주간 준비 상태가 보호선 매도를 발생시키면 pending exit intent로 남긴다. 사용자가 실행하지 않은 상태에서 다시 IDLE로 자동 초기화하지 않는다.

### 8.2 운영 순서

1. 주간 완료 일봉 확보 및 확정 신호 스냅샷 저장.
2. 실행일 전 리포트는 ‘예정’ 상태, 거래가능 수량·현금·새 참고가격 검증 후 지시 준비.
3. 사용자가 계좌 상태 일치 확인. 불일치/미결 주문이 있으면 주문 준비 차단.
4. 매도 지시 먼저. 체결된 만큼만 실현 수익·현금 갱신. 매도 예정액을 가용현금처럼 쓰지 않음.
5. 기존 main/sub 지시. 그 후 재진입/topup 예산 확정.
6. 사용자가 증권사 주문. 사이트에 주문 제출 표시하고 실제 체결 입력.
7. 잔여 미체결 수량과 예약 현금 유지. 매수 체결 정정은 원장 취소/대체 이벤트로 처리.
8. 00:00 창 종료. 미실행 지시는 만료/보류로 표시, 자동 완료 없음. 다음 주에 실제 상태와 새 신호로 재평가. 미실행 exit intent는 별도 해결 필요 상태로 남기고 신규 discretionary 매수 차단.

### 8.3 부분체결과 단계 완료

주문을 만들 때 목표 수량과 관련 단계들을 고정. 부분체결 때 잔여 목표량만 남긴다. 매번 현재 수량의 10%를 다시 계산해서 주문을 늘리지 않는다. 명시적 취소 후 실제 체결량을 기록하며 미완료 단계는 보류 상태로 둔다. 다음 신호에서 계속 필요하면 남은 수량만 새 지시로 연결한다. 사용자 외부 매매로 목표가 무효가 되면 재조정 필요 상태로 차단.

합산 주문의 Fill은 PlannedOrderAllocation을 따라 순차/비례 중 정해진 규칙으로 배분(기본: 전략 우선순위→lot.createdAt). 주문 시 배분표를 고정. rounding 오차의 마지막 잔량 배분 규칙 테스트 필수.

### 8.4 현금과 증권사 현실

계좌가 미결제 매도대금으로 재매수 가능한지 설정한다. 모르면 미결제 금액은 제외. 주문 가능 현금은 증권사 입력값과 원장 계산값 중 보수적인 값을 사용하고 차이를 표시. 배당 자동 재투자는 증권사 실제 체결을 가져와 기록하기 전까지 가정하지 않는다. 실제 외부 입출금·환전·세금·수수료를 기록하며 투자 성과와 구분한다.

### 8.5 신규 사용자 초기 설정

새 자금으로 시작: 실제 총투자금, USD/KRW 현금, 환전 내역, 수량 단위, 수수료 입력 → 50:50 최초 배분 초안 → 실제 체결 등록.
기존 보유로 시작: 수량/현금/취득단가뿐 아니라 전략 lot anchor·이미 실행한 단계·마지막 익절·손절/sub 이력이 필요. 이력이 없으면 임의 추정하지 말고 ‘전략 상태 설정 필요’. 기존 보유를 새 사이클로 편입하는 작업은 사용자 명시 확인과 적용일을 기록.

## 9. 수익률과 회계 정의

- E_USD = USD 주식 평가액 + USD 현금 + 기타 투자용 현금의 USD 환산.
- E_KRW = 각 통화 자산의 평가시점 환율 환산합. 대기 달러도 환율 영향을 받음.
- 금액 손익 = 현재 총자산 + 누적 외부 출금 - 누적 외부 입금. 최초 원금은 입금에 포함.
- 외부 입출금 없음: 총수익률 = E_t/E_0 - 1.
- 외부 입출금 있음: 공인된 일관된 TWR를 기본 성과로 사용. 현금 흐름 직전/직후 평가 가능하면 구간 체인링크. 평가가 부족하면 Modified Dietz를 별도 명칭으로 표시하고 정확한 TWR라고 부르지 않는다. XIRR은 보조이며 해 없음/복수해 처리.
- 투자 손익/평가 손익/실현 손익/배당은 원장으로 연결. 단순 현재주가-anchor는 회계 수익률이 아니라 ‘전략 기준가 대비 변동률’이다.
- 계좌 MDD는 현금 포함 총자산의 입출금 조정 수익률 지수로 계산. 외부 출금을 투자 손실로 처리하지 않음.
- 배당을 실제 원장에 넣고 동시에 adjusted-close 총수익 배수를 실거래 잔고에 적용해 이중 계산하지 않는다.
- 계좌 전액이 실제 주식시장에 투자된 것처럼 표시하지 않는다. 현금 포함·미포함 수익률을 섞지 않음.
- 과거 분석은 시작일·종료일·데이터 출처·수수료·체결 가정을 입력해 별도 모드로 실행한다. 시작일로부터 매년 같은 날짜에 평가하며 휴장일이면 다음 거래일을 사용한다. 결과를 실제 계좌 수익률처럼 표시하지 않는다.

## 10. 데이터 모델 — 최소 테이블

모든 금액 NUMERIC, 시간 timestamptz UTC, 거래소 거래일 DATE. 임의 boolean 여러 개보다 enum/state와 버전 사용.

| 테이블 | 주요 필드/제약 |
|---|---|
| users | id, normalized_email unique, password_hash nullable, password_changed_at, credential_version, created_at |
| recovery_codes | id, user_id, code_hash unique, created_at, consumed_at, revoked_at |
| auth_rate_limits | bucket_key, window_start, count, unique bucket/window |
| sessions | id, user_id, token_hash unique, credential_version, expires_at, revoked_at |
| portfolios | id, name, mode, base_currency, initialized_at, row_version |
| portfolio_members | portfolio_id, user_id, role; 단일 공유계좌도 서버 권한검사 |
| strategy_versions | id, immutable config_json, config_hash, effective_at |
| instruments | symbol, exchange, quote_currency, quantity_step |
| exchange_sessions | exchange, session_date, open_at, close_at, holiday/revision |
| daily_bars | symbol, session_date, open/high/low/close, adjustment_type, finalized, revision, source; unique version |
| market_quotes | symbol, price, observed_at, fetched_at, delay_seconds, source |
| fx_rates | pair, observed_at, rate, source |
| corporate_actions | symbol, effective_date, type, ratio, provider_id unique |
| lots | portfolio_id, symbol, origin, anchor, qty, state_json, revision, parent_order_id |
| cash_ledger | portfolio_id, currency, signed_amount, type, occurred_at, settlement_state, reference unique |
| fills | portfolio_id, order_id nullable, symbol, side, quantity, price, fee, executed_at, broker_trade_id unique nullable |
| lot_events | lot_id, event_type, qty_delta, payload, source_event_id unique, version |
| weekly_signals | portfolio_id, market_week, config_hash, snapshot_hash, signal_payload, created_at; unique active revision |
| execution_sessions | portfolio_id, market_week, window_start/end, status, discretionary_cap, reserved/spent, row_version |
| action_plans | execution_session_id, signal_id, balance_revision, quote_snapshot_id, revision, status |
| planned_orders | plan_id, symbol, side, target_qty, reserved_cash, status, reason_codes, idempotency_key unique |
| planned_order_allocations | order_id, lot_id, quantity, step, priority |
| valuation_snapshots | portfolio_id, asof, equity, cash, pnl, returns, data_quality |
| daily_reports | portfolio_id, report_date_kst, snapshot_version, content_json |
| job_runs | job_key unique, status, started/finished, attempt, error_code |
| audit_events | actor, action, resource_id, before/after 요약, timestamp, request_id |

코드와 DB 식별자는 영어로, 사용자 화면은 한국어로 작성한다.

원장 append-only를 원칙으로 하고 정정은 반대 이벤트/대체 이벤트. Fill unique 제약 + 거래 단위 optimistic/pessimistic lock으로 두 탭 동시 입력 방지. 계좌 row_version이 바뀌면 오래된 ActionPlan 실행 확인을 거절하고 재계산 안내.

## 11. API 계약

공개(권한 판별 포함, 별도 rate limit):
- POST /api/auth/password-step {email} → {state: DENIED|FIRST_SETUP|PASSWORD_REQUIRED}
- POST /api/auth/password/setup {email, adminToken, newPassword, confirmPassword} → {recoveryCodesOnce}; 자동 로그인 없음
- POST /api/auth/login {email, password} → session cookie
- POST /api/auth/password/reset {email, proofType, proof, newPassword, confirmPassword} → {recoveryCodesOnce}; 세션 전부 폐기
- POST /api/auth/recovery-codes/rotate {currentPassword} → {recoveryCodesOnce}; 로그인 및 기존 비밀번호 확인 필수
- POST /api/auth/logout

보호 API(모두 서버 requireAdmin + portfolio membership):
- GET /api/dashboard?portfolioId=
- GET /api/portfolio, /api/lots, /api/performance, /api/reports
- POST /api/portfolio/initialize
- POST /api/execution-sessions/prepare — 준비/재계산, 외부 주문 전송 아님
- GET /api/execution-sessions/current
- POST /api/orders/:id/submitted — 증권사 주문 제출 상태 기록
- POST /api/orders/:id/fills — 실제 체결 입력, idempotency key 필수
- POST /api/orders/:id/cancel — 미체결 잔량 취소
- POST /api/ledger/cash-event — 입출금/환전/배당/비용
- POST /api/reconcile — 계좌 현황과 원장 비교
- GET /api/export — 인증된 CSV, Excel 수식 주입 방지

운영 작업:
- GET 또는 POST /api/jobs/tick (선택한 Vercel 실행 방식에 맞춤), CRON_SECRET 또는 해당 플랫폼 제공 인증 검증.
- 작업은 내부 job key로 중복 방지, HTTP 요청 한 번을 정확히 한 번의 실행으로 가정하지 않음.

오류: AUTH_REQUIRED, FORBIDDEN_EMAIL, INVALID_CREDENTIALS, PASSWORD_POLICY_FAILED, ADMIN_TOKEN_INVALID, ADMIN_TOKEN_NOT_CONFIGURED, RECOVERY_CODE_INVALID, FIRST_SETUP_REQUIRED, SETUP_ALREADY_COMPLETED, RATE_LIMITED, DATA_STALE, MISSING_HISTORY, OUTSIDE_WINDOW, BALANCE_MISMATCH, INSUFFICIENT_CASH, PLAN_STALE, DUPLICATE_FILL, CONFIG_ERROR.
에러 stack·DB URL·이메일 목록·provider key를 응답하지 않는다.

## 12. 배치·스케줄 설계

- 거래일 종료 후 완료된 시세를 수집하고 오늘의 리포트를 만든다. 주간 마지막 거래일 데이터가 확정되면 다음 실행 회차 신호를 만든다.
- 실행일 KST 23:20 전 준비를 목표로 한다. 23:30 접속 시 신선도·계좌 상태 확인 후 실제 지시 준비. 준비 작업 지연을 감지하고 ‘준비 중’을 표시한다.
- 최신 Vercel Cron/Schedules 공식 문서와 실제 요금제의 빈도·정확도·시간대·실행시간 제한을 확인하여 연결한다. 예약이 23:30에 정확히 실행된다고 보장하지 않는다.
- UTC cron 스케줄을 사용할 경우 KST 23:20=14:20 UTC. 매일 tick을 호출하더라도 DB의 미국 캘린더와 executionSession이 실행 여부를 결정한다. 운영자가 지정한 주간 규칙은 변하지 않는다.
- 브라우저가 닫혀 있어도 신호/리포트 저장은 진행되게 한다. 브라우저 setInterval만으로 스케줄 구현 금지.
- 비밀번호 검증과 시장 데이터 장기 수집 작업은 분리. 서버리스 타임아웃 내 chunk 처리, 체크포인트, 재시도, 재시도 중복 방지. 오래 걸리는 백테스트는 별도 job/worker에서 수행.
- Cron 실패에 대한 플랫폼 자동 재시도를 가정하지 말고 앱 job_runs 기준 제한된 재시도와 수동 재실행을 구현.
- MVP에는 이메일 발송 기능이 없다. 로그인·복구·리포트 모두 메일 서비스에 의존하지 않는다.

## 13. 환경변수와 배포

```dotenv
# 필수, 서버 전용. 실제 값은 Vercel에만 등록
admin_email=owner@example.com
ADMIN_PWTOKEN=REPLACE_WITH_RANDOM_256_BIT_SECRET
DATABASE_URL=postgresql://...
APP_URL=https://your-domain.example
CRON_SECRET=GENERATE_CRYPTOGRAPHIC_SECRET
MARKET_DATA_PROVIDER=CONFIGURE_PROVIDER
MARKET_DATA_API_KEY=CONFIGURE_KEY
# 아래 공급자들이 같으면 하나의 adapter로 처리 가능
FX_DATA_PROVIDER=CONFIGURE_PROVIDER
FX_DATA_API_KEY=CONFIGURE_KEY
TRADING_CALENDAR_PROVIDER=CONFIGURE_PROVIDER
# 운영 기본값
APP_TIMEZONE=Asia/Seoul
APP_MODE=paper
```

- .env.local, DB dumps, 실제 API키, 비밀번호, 관리자 비밀키/복구코드, 세션, 계좌 내역을 GitHub에 올리지 않는다. .env.example은 placeholder만.
- 발신 도메인·메일 DNS·Resend·SMTP 설정 불필요. Vercel에 admin_email과 ADMIN_PWTOKEN을 등록하고 재배포한다. 사용자 비밀번호 원문은 환경변수에 저장하지 않고 DB에 Argon2id hash만 저장한다. ADMIN_PWTOKEN은 서버 환경변수에 보관하는 관리자 키다.
- GitHub main→Vercel Production, PR→Preview. Preview DB·허용 이메일·관리자 비밀키/복구코드·세션을 Production과 분리. PR에서 운영 DB 마이그레이션 실행 금지.
- DB migration 파일을 커밋하고 CI에서 빈 DB 적용 검증. 운영 migration은 백업과 이전/새 앱 호환성 검토 후 실행.
- CI: install frozen lockfile → lint → typecheck → unit/integration → production build → E2E. 유료 외부 서비스 없이 mock provider로 CI 수행. 운영 키 없는 CI를 실패 메시지 없는 가짜 live 모드로 통과시키지 않음.
- README에 Vercel 환경변수 설정·배포·도메인·최초 비밀번호 설정/로그인 테스트·데이터 공급자 연결·작업 등록·초기 원장 입력·백업 복원 단계 기재.
- 세션 권한 검사, migrations, DB 연결 풀, Node runtime 지원, deployment cold start를 검증한다.

## 14. 디렉터리 제안

```text
src/app/(public)/login/
src/app/(protected)/{page,actions,portfolio,reports,history,performance,settings}/
src/app/api/auth/
src/app/api/jobs/
src/components/dashboard/
src/components/actions/
src/lib/auth/                  # allowlist, password, recovery, session, rate limit
src/lib/strategy/              # pure deterministic functions only
  config.ts indicators.ts profit-exit.ts stoploss.ts sub-buy.ts
  allocation.ts schedule.ts planner.ts types.ts
src/lib/ledger/                # fill, allocation, reconcile, returns
src/lib/market-data/           # provider interface + adapters
src/lib/jobs/
src/lib/db/
src/lib/validation/
tests/unit/ tests/integration/ tests/e2e/ tests/fixtures/
docs/ README.md .env.example
```

엔진은 UI/DB/HTTP/LLM에 의존하지 않는 순수 함수로 분리. timestamp와 price snapshot은 입력값. Date.now를 엔진 내부에서 호출해 재현성을 깨지 않는다.

## 15. 필수 검증 시나리오와 인수 기준

### 인증

1. 이메일 아래 ‘비밀번호’ 버튼. 비허용 이메일 클릭 시 정확히 ‘접근 불가입니다.’ 경고. 관리자 키를 알아도 비허용 이메일 setup/login/reset 실패.
2. 허용·미설정 이메일은 ‘최초 로그인입니다. 비밀번호를 설정하세요.’ 모달. 관리자 토큰·새 비밀번호·확인 필수.
3. 현재 ADMIN_PWTOKEN 일치 시 최초 설정 성공. 누락/오류/길이초과 입력 거절. 서버 변수 누락/placeholder면 해당 경로 fail closed. 두 동시 setup 중 하나만 성공.
4. 이미 설정된 계정은 setup 덮어쓰기 불가. 이후 비밀번호 로그인에는 관리자 토큰을 요구하지 않는다.
5. 비밀번호 입력창 아래 ‘*비밀번호 재설정’. 기존 비밀번호/복구코드/ADMIN_PWTOKEN 각각 정상·오류 테스트. 새 비밀번호 두 번만으로 reset 불가.
6. 재설정 후 옛 비밀번호·해당 계정 전체 세션·기존 복구코드 거부. ADMIN_PWTOKEN은 그대로 유효: 같은 값으로 이후 정상 관리자 작업이 가능함을 검증. 일회용이라고 처리하지 않음.
7. 키 교체 재배포 후 새 값만 허용, 운영 중 남아 있는 배포 URL의 접근 차단까지 검증. Preview에는 운영 키/DB가 없음.
8. allowlist 제거 후 로그인·setup·reset·세션 API 전부 거부. CSRF·위조 portfolioId·계정 선점 차단.
9. rate limit는 여러 인스턴스에서 적용. 키/비밀번호 변경과 동시 요청 경쟁 테스트. credential_version이 옛 hash 기반 세션 발급을 막음.
10. 관리자 키의 서버값·비밀번호·hash·복구코드가 번들/로그/URL/에러에 노출되지 않음. 복구코드 원문은 의도된 1회 응답에만 포함. auth API no-store.
11. 메일키와 터미널 발급 명령 없이 빌드·최초 설정·로그인·재설정 E2E 통과. 메일 API 호출 0회.
12. 비밀번호 불일치/한글·공백/붙여넣기/입력보기/포커스/모바일 검증. 256-bit 긴 관리자 키 입력·검증 지원.
13. 빈 DB에서 최초 관리자 설정부터 로그인·계좌 생성·재설정까지 전체 흐름이 독립적으로 동작함.

### 전략 단위 테스트

1. 초기 총자금 2,000만원: 주식 1,000만원·현금 1,000만원, 비중 합 100%.
2. 현금 조절 단순 예: A=2,000만원 C=1,000만원, 모든 후보 충분 → B=100만원(비용 포함). C=650만원 → B=50만원. C=590만원 → 신규 0.
3. 추세 실패/222봉 부족 후보 매수 없음. 특정 후보만 통과하면 그 후보 부족액 한도까지만 집행.
4. 100주에서 main 두 단계 완료→137.5주. 부분 익절 네 단계 완료→30.24주(추가매수 없는 별도 사례).
5. anchor=100, 주간 종가 200→ARMED1; 다음195→전량 신호. 205 확인 후200→전량 신호.
6. 230→ARMED2, 235확인 전225이하 신호; 235확인 후230복귀 신호. 상위 단계 교체/250/255/275/280/300 동일 검증.
7. 주중 high=235라도 마지막 종가=220이면 230도달로 인식하지 않음.
8. stoploss2 최종 main 완료 후 close70→절반, close60→잔여 전량. nostoploss2는 손절하지 않음.
9. 50주 손절이면 sub15/15/20주. 주당 한 단계, main anchor 불변, 후속 매도로 미완료sub취소.
10. ETF익절 후 27일 topup거절,28일 조건충족허용. 실보유0 재진입의 예외 및 동회차 매도금지.
11. 독립 새묶음이 기존 anchor/익절이력을 바꾸지 않음. 매수원가와 전략기준가 분리.
12. 재실행/새로고침/두탭으로 weekly5% cap 중복 집행 불가.
13. 1주에 다수 임계값 통과: 순서·우선순위·수량 정확.
14. 서로 다른 묶음 매도/main매수 충돌: topup금지, 기존 단계 주문만 순차 유지.

### 원장·데이터·시간 테스트

- 주문 제출만으로 원장 수량이 바뀌지 않음. 부분체결·중복체결·취소·체결 정정 검증.
- 실제 잔여보다 큰 매도와 가용현금 초과 주문 차단. 미결제 매도대금 설정 반영.
- 소수점 불가 계좌 수량 내림 및 최소 주문 처리.
- DST 전후에도 KST23:30 고정, 미국 월요일휴장/금요일휴장/연말연초 거래 주간 정확.
- 미래 데이터를 제거해도 과거 지시가 같음. 주중 데이터가 확정 주간 신호를 덮어쓰지 않음.
- 결측·stale·provider장애·분할·배당·중복 이벤트·환율 누락시 품질 안내.
- 외부 입출금이 수익률을 인위적으로 만들지 않음. 현금·주식 합계와 원장 합계 일치.
- Cron 중복/늦은 호출/배포 직후재호출: 주간신호 및 예산 1회만 생성.

### 검증 데이터와 재현성

`tests/fixtures/strategy-cases.json`의 합성 사례와 이 문서의 수치 예제로 엔진을 검증한다. 테스트 전용 fixture는 실계좌 화면에서 사용하지 않는다. 실제 시세 기반 백테스트 기능은 데이터 공급자·기간·조정 방식·체결 시각·환율·비용을 명시한 독립 실행으로 구현한다.

데이터를 확보하지 못한 기간이나 시각의 수익률을 생성하지 않는다. 일봉 시가/종가를 지정 시각의 대용으로 쓰는 경우 사용자가 선택하게 하고 결과를 근사 분석으로 표시한다. 원본 파일 hash와 설정 hash를 저장해 재현성을 확보한다. 신호 생성 시점 이후 자료를 제거한 테스트에서도 그 시점까지의 결과가 동일해야 한다. 특정 수익률에 맞추려고 규칙을 변경하거나 결과값을 하드코딩하지 않는다.

## 16. 개발 진행 순서와 완료 조건

Phase 1: 프로젝트/DB/환경변수/인증/보호레이아웃/데모 모드. 비허용 접근 차단 및 안전한 최초 설정/재설정 E2E 우선.
Phase 2: 실제 계좌 초기화·원장·묶음·체결·정정·계좌조정. 계산 입력의 진실성을 확보.
Phase 3: 독립 순수함수 규칙 엔진과 합성 사례·경계값·시간 순서 테스트.
Phase 4: 데이터 provider·캘린더·완료봉·신호스냅샷·주간 작업.
Phase 5: 메인 대시보드·오늘 리포트·지시 카드·실행 단계·성과 화면.
Phase 6: Preview에서 전체 플로우 검증, 운영 도메인/키 연결 및 ADMIN_PWTOKEN 등록, 사용자 계좌로 paper 모드 점검.

완료 산출물: 실행 가능한 GitHub 프로젝트, DB migration, .env.example, README, 전략 설명, API 계약, 테스트 결과, Vercel 설정, 운영 체크리스트. 가격·계좌 원장이 비어 있으면 빈 상태로, 연결되면 실제 값으로 동작해야 한다. 준비 안 된 서비스는 ‘연결 필요’로 표시하고 완료라고 보고하지 않는다.

최종 개발 보고에는 구현한 것, 테스트한 것, 미연결 외부서비스, 사용자가 입력할 환경변수/계좌정보, 알려진 한계를 간결히 적는다. 승인 없이 새 전략이나 새 매매 시간을 추가하지 않는다.

## 17. 공식 문서 참고(구현 시 재확인)

- Next.js 인증: https://nextjs.org/docs/app/guides/authentication
- Next.js 환경변수: https://nextjs.org/docs/app/guides/environment-variables
- Vercel 예약 작업: https://vercel.com/docs/schedules/cron-jobs
- Vercel 예약 작업 운영: https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs
- OWASP 비밀번호 저장: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- OWASP 비밀번호 복구: https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html

로그인·비밀번호 hash·계정 복구·서버 권한·비공개 환경변수·작업 스케줄 제약은 위 공식 문서를 확인해 구현한다. 문서의 링크가 바뀌면 공식 사이트의 최신 경로로 확인한다.
