# Classroom Live 5분 발표

2026-12-02 기준, 8장 / 총 300초 목표 구성입니다. 실제 말하는 속도에 맞춰 발표 전에 연습하세요.

[발표자료 PDF](presentation/ClassroomLive-Presentation.pdf) · [대본 PDF](presentation/ClassroomLive-Script.pdf) · [편집용 PowerPoint](presentation/ClassroomLive-Presentation.pptx) · [텍스트 대본](presentation/ClassroomLive-Script.txt)

회사 회의·사내 교육·스터디 활용을 설명합니다. Java 포함 Windows ZIP, EXE·바탕화면 앱, 각 서버 PC의 IP 자동 입력, 최초 CA 등록과 사용자 승인, 서버 PC의 로컬 접속과 참여자 LAN 접속을 구분합니다. 실제 공유·통화와 공개 사이트의 합성 예시도 구분합니다.

검증은 Java가 보이지 않는 경로와 새 한글 폴더에서 실행한 ZIP 테스트, 실제 HTTPS·계정·프로세스 검사, 한 PC의 합성 미디어 검증 범위입니다. 다른 물리 PC 여러 대의 미디어 품질을 보장하지 않습니다.

## 1. Classroom Live

00:00~00:20 / 20초

안녕하세요. 내부망 협업 도구 클래스룸 라이브를 소개하겠습니다. 같은 네트워크의 사람들이 화면을 공유하고 화상통화와 코드 채팅을 함께 사용하는 프로젝트입니다. 회사 회의와 사내 교육, 스터디처럼 소규모로 함께 작업하는 상황을 대상으로 구성했습니다.

근거: [자료 1](https://github.com/breadhun0814/classroom-live-java/blob/main/README.md)

## 2. 자료를 보며 대화하는 협업 공간

00:20~00:50 / 30초

회의나 실습에서는 같은 자료를 보면서 질문하고, 필요한 코드를 남기는 일이 자주 생깁니다. 클래스룸 라이브는 이 활동을 한 공간에서 이어가는 도구입니다. 서버 PC 한 대가 방과 계정을 관리하고, 참여자는 브라우저에서 비밀번호 방에 들어옵니다. 교실뿐 아니라 회사와 교육기관에서도 PC 사이의 직접 통신이 허용된 내부망이라면 활용할 수 있습니다.

근거: [자료 1](https://github.com/breadhun0814/classroom-live-java/blob/main/README.md), [자료 2](https://github.com/breadhun0814/classroom-live-java/blob/main/docs/PORTFOLIO_KO.md)

## 3. 화면 공유와 통화를 함께 사용

00:50~01:35 / 45초

핵심 기능은 화면 공유와 화상통화입니다. 발표자는 탭이나 창을 골라 보여 주고, 글자를 선명하게 보거나 움직임을 우선하는 설정을 선택합니다. 통화에서는 카메라와 마이크를 고르거나 듣기만 참여할 수 있습니다. 공유와 통화는 따로 조작하므로 통화에서 나가도 공유 화면을 계속 볼 수 있습니다. 대화창에는 일반 메시지와 줄바꿈을 유지하는 코드를 남기고, 답장이나 고정 기능으로 중요한 내용을 확인할 수 있습니다.

근거: [자료 1](https://github.com/breadhun0814/classroom-live-java/blob/main/README.md), [자료 2](https://breadhun0814.github.io/classroom-live-java/#media-guide)

## 4. Java 설치 없이 앱으로 서버 시작

01:35~02:25 / 50초

설치는 서버 PC와 참여자 PC로 나눕니다. 서버는 자바가 포함된 윈도우 64비트용 ZIP 전체의 압축을 풀고 클래스룸 라이브 실행 파일을 누릅니다. 자바를 따로 설치하거나 다운로드할 필요가 없습니다. 첫 설정 창은 실행한 컴퓨터의 IP와 허용 대역을 자동으로 채웁니다. 다른 PC에서도 그 컴퓨터의 주소를 찾으며, 필요하면 다시 가져오기를 누릅니다. 주소를 확인하고 관리자 계정을 정한 뒤 방화벽 요청을 승인하면 바탕화면 앱으로 서버를 켤 수 있습니다. 처음부터 CMD 창을 사용하지 않습니다. 참여자는 운영자가 만든 설치팩으로 준비하고 브라우저로 접속합니다.

근거: [자료 1](https://github.com/breadhun0814/classroom-live-java/blob/main/docs/BUNDLED_JAVA_2026-12-02.md), [자료 2](https://breadhun0814.github.io/classroom-live-java/install.html)

## 5. 첫 접속에는 인증서 등록이 필요

02:25~03:00 / 35초

서버가 켜졌는데 비공개 연결이 아니라는 경고가 나타날 수 있습니다. 브라우저가 이 서버의 인증서를 아직 신뢰하지 않기 때문입니다. 서버 앱의 사이트 열기는 이 PC의 로컬 주소를 사용합니다. 인증서가 없으면 지문과 등록 범위를 먼저 보여 주고, 사용자가 직접 인증서 등록 후 열기를 선택합니다. 현재 윈도우 사용자에게만 등록하며 경고가 남으면 브라우저를 완전히 닫았다가 다시 엽니다. 참여자 PC도 전달받은 설치팩으로 등록합니다.

근거: [자료 1](https://github.com/breadhun0814/classroom-live-java/blob/main/src/BrowserTrust.java), [자료 2](https://github.com/breadhun0814/classroom-live-java/blob/main/scripts/register-browser.ps1), [자료 3](https://github.com/breadhun0814/classroom-live-java/blob/main/SERVER_APP_KO.md)

## 6. 사용 프로그램과 기술의 역할

03:00~03:55 / 55초

사용한 프로그램과 기술을 설명하겠습니다. 서버는 자바와 JDK의 HTTPS 서버 기능으로 만들고, 계정과 대화는 JSON 파일에 저장합니다. 자바 21 실행 환경은 앱에 함께 넣었습니다. 화면은 HTML과 CSS로 구성하고, 자바스크립트로 버튼과 채팅을 동작시킵니다. 영상과 음성의 직접 전송에는 웹알티씨를 사용합니다. 서버 관리 창은 스윙으로 만들고, 제이링크로 실행 환경을 묶은 뒤 제이패키지로 명령 창 없는 실행 파일을 만듭니다. 파워셸은 방화벽과 인증서, 바로가기를 준비합니다. 소개 사이트는 깃허브 페이지스로 공개했고, 노드제이에스와 제이에스돔, 플레이라이트는 개발 검증에 사용했습니다.

근거: [자료 1](https://github.com/breadhun0814/classroom-live-java/blob/main/README.md), [자료 2](https://github.com/breadhun0814/classroom-live-java/blob/main/Build.java), [자료 3](https://github.com/breadhun0814/classroom-live-java/blob/main/scripts/package-windows.cjs), [자료 4](https://github.com/breadhun0814/classroom-live-java/blob/main/scripts/runtime-source.json)

## 7. 검증 결과와 남은 확인 범위

03:55~04:35 / 40초

새 ZIP을 한글 경로에 풀고 시스템 자바를 찾을 수 없는 조건에서도 앱이 실행되는지 확인했습니다. IP 자동 감지, 최초 설정과 바로가기, 실제 HTTPS 로그인, 종료와 재시작도 검사했습니다. 이 PC에서 사용자 승인 후 인증서가 등록된 상태를 확인했습니다. 미디어 검증은 한 PC의 브라우저 두 세션과 합성 화면, 카메라를 사용한 범위입니다. 서로 다른 실제 PC의 연결 품질과 여러 대의 동시 영상, 장시간 사용은 추가 확인이 필요합니다. 최대 여덟 접속이라는 정원도 영상 성능 보장 수치는 아닙니다.

근거: [자료 1](https://github.com/breadhun0814/classroom-live-java/blob/main/docs/BUNDLED_JAVA_2026-12-02.md), [자료 2](https://github.com/breadhun0814/classroom-live-java/blob/main/docs/VERIFICATION_2026-11-27.md), [자료 3](https://github.com/breadhun0814/classroom-live-java/blob/main/docs/MEDIA_DEMO_AUDIT_2026-11-30.md)

## 8. 웹에서 체험하고 ZIP으로 실행

04:35~05:00 / 25초

공개 사이트에서는 합성 자료로 공유와 통화 조작을 먼저 둘러볼 수 있습니다. 실제 기능은 내려받은 앱으로 서버를 켠 뒤 사용합니다. 설치 없이 보는 웹의 예시와 설치 후 사용하는 실제 협업 기능을 구분해 안내했습니다. 앞으로는 실제 PC 사이의 연결과 장시간 사용을 확인하겠습니다. 감사합니다.

근거: [자료 1](https://breadhun0814.github.io/classroom-live-java/#demo), [자료 2](https://github.com/breadhun0814/classroom-live-java/blob/main/README.md)
