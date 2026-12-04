# Weekly Portfolio — 신규 웹앱 개발 패키지

개인용 ETF 포트폴리오와 주간 매매 행동을 관리하는 웹앱을 처음부터 개발하기 위한 독립 명세입니다.

## 파일

- DEVELOPMENT_SPEC.md: 제품·화면·인증·투자 규칙·DB·API·테스트·배포 상세 명세.
- START_HERE.md: 개발 에이전트에 붙여 넣을 시작 프롬프트.
- SETUP_GUIDE.md: 처음 설치하는 운영자를 위한 설정·사용 안내.
- strategy-config.json: 투자 규칙 설정의 초기값.
- .env.example: 비밀값 없는 환경변수 템플릿.
- tests/fixtures/strategy-cases.json: 전략 엔진 검증에 사용할 합성 사례.

## 사용

압축을 풀어 새 프로젝트에 넣고 START_HERE.md의 프롬프트를 개발 도구에 전달합니다. DEVELOPMENT_SPEC.md가 전체 기준이며 대화 내용이나 다른 문서를 읽지 않아도 개발할 수 있습니다.

실제 admin_email, ADMIN_PWTOKEN, DB 및 데이터 공급자 키는 운영 환경에 설정합니다. 이 패키지는 개발 명세이며 배포된 앱이나 실제 매매 지시가 아닙니다.
