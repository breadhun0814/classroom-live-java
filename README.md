<div align="center">

![Classroom Live](docs/assets/cover.svg)

# Classroom Live

### 같은 내부망에서 운영하는 화면 공유·화상 통화·코드 채팅 서비스

**Java HTTPS 서버 · WebRTC P2P · 회사·교육·스터디 내부망 · 외부 서비스 없는 실행**

[포트폴리오 상세](docs/PORTFOLIO_KO.md) · [검증 기록](docs/VERIFICATION_2026-11-27.md) · [한국어 설치 안내](docs/guide-ko.md) · [English](README_EN.md)

**[포트폴리오 사이트 열기](https://breadhun0814.github.io/classroom-live-java/)** — 실제 앱 화면, 브라우저 예시 체험, 기술 설계와 검증 결과를 볼 수 있습니다.

[Windows 실행용 ZIP](downloads/ClassroomLive-Windows.zip) · [참가자 접속 도구 ZIP](downloads/ClassroomLive-Participant.zip) · [참가자 인증서만 설치](certificate.html) · [서버 빠른 설치 안내](install.html) · [사이트 점검·설치 개선 기록](docs/AUDIT_INSTALL_2026-11-27.md)

</div>

## 최신 방 화면: 통화 영상·화면공유·파일·대화 관리

- 왼쪽의 작은 통화 영상에서 사람을 선택해 공유 화면 옆에 크게 봅니다. 영상 확대는 기존 수신 스트림을 사용하며 소리를 이중 재생하지 않습니다.
- **화면공유 설정** 버튼에서 공유 모드·해상도·프레임·전송 품질·코덱을 조정합니다. 공유 중 화질 변경은 통화 카메라를 유지하며, 코덱은 다음 공유부터 적용합니다.
- 아래쪽 **파일 전송 / 전송한 파일 목록**에서 자료를 주고받습니다. 파일당 20MiB, 방당 50개·200MiB이며 방 참여자만 다운로드합니다.
- 본인 메시지 삭제, 방장·관리자의 메시지 삭제와 확인 후 **대화 비우기**를 제공합니다. 다른 참여자 화면에도 반영합니다.

[최신 방 화면 안내·검증 범위](docs/ROOM_WORKSPACE_2026-12-07.md) · [서버 Windows ZIP](downloads/ClassroomLive-Windows.zip)

서버 앱 1.6.1입니다. 통화 목록을 넓히고 상태·화질 정보는 접힌 설정으로 옮겼습니다. 기존 서버는 **data를 유지**하며 앱 전체를 교체하고 브라우저를 새로고침하세요. 참가자 도구는 계속 사용할 수 있습니다. 첨부 자료까지 보존하려면 data 전체를 백업합니다. 기존 발표자료·PDF는 유지합니다.

## 최신 기능: 참가자 파일 실행 시 서버 주소 자동 검색

[참가자 자동 설정 파일](downloads/ClassroomLive-Participant.vbs) · [대체 ZIP](downloads/ClassroomLive-Participant.zip) · [상세 안내](docs/DIRECT_CONNECT_2026-12-07.md)

`ClassroomLive-Participant.vbs` 하나를 실행 → 같은 내부망 서버 자동 검색 → 한 대면 주소 자동 입력, 여러 대면 선택 → **참가하기** → 최초 신뢰 등록 직접 승인 → 사이트 자동 열기. 참가자에게 Java나 서버 앱은 필요 없습니다. 운영자가 인증서·초대 파일을 따로 생성해서 보낼 필요도 없고, ZIP 압축 해제나 인증서 선택도 없습니다.

검색이 막힌 환경에서는 주소를 직접 입력할 수 있습니다. 포트 없는 IP는 기본 `8443`을 사용합니다. 도구가 해당 서버의 공개 CA를 가져와 유효기간·CA 여부·호스트 이름·HTTPS 인증서 연결 관계를 검사합니다. **주소만 쓰는 첫 연결은 운영자의 신원을 독립적으로 증명하지 않으므로**, 이 한계를 알리는 확인 창에서 참가자가 직접 신뢰 등록을 승인합니다. 선택 항목에 별도로 받은 지문을 넣거나 기존 **접속정보 복사** 내용을 사용하면 지문까지 일치해야 진행합니다. 같은 CA를 이미 신뢰하면 재등록 없이 사이트를 엽니다.

**서버도 최신 ZIP으로 업데이트해야 자동 검색에 응답합니다.** 기존 `data`를 유지하며 앱 전체를 교체하고, 서버 관리 앱의 **참가자 접속 허용**에서 Windows 관리자 승인을 진행하세요. 새 설치는 접속 허용을 선택하면 TCP HTTPS와 UDP 38443을 설정한 내부망 대역에 함께 허용합니다. [자동 검색 구조와 검증 범위](docs/LAN_DISCOVERY_2026-12-07.md)를 확인하세요.

공통 참가자 파일은 미리 받아 둘 수 있으며 이후에는 같은 내부망에서 서버가 켜져 있으면 인터넷 없이 사용합니다. 브라우저 페이지 자체가 인증서를 무단 등록하거나 기기 권한을 대신 승인하지는 않습니다. 서버의 **참가자 ZIP 저장** 대체 방법도 유지합니다.

## 파일로 전달할 때: 서버별 인증서 포함 참가자 ZIP

공개 사이트의 공통 등록 도구에는 서버 인증서를 미리 넣을 수 없습니다. 새 서버를 처음 설정할 때 CA가 새로 생기기 때문입니다. 운영자는 서버 관리 앱의 **참가자 ZIP 저장**으로 인증서와 도구가 함께 든 ZIP 하나를 저장해 전달합니다. 참가자는 추가 파일 선택 없이 `Install-Certificate.vbs`를 실행하면 됩니다.

같은 CA를 이미 등록했으면 다시 설치하지 않습니다. 이전에 받은 인증서 포함 참가자 ZIP도 같은 CA에 대해서는 그대로 사용할 수 있습니다. 기존 `data`를 보존한 업데이트·이전은 CA를 유지하고, 새 서버 설정은 새로운 CA를 만듭니다. 특정 서버의 CA를 공통 배포 ZIP에 고정하지 않습니다.

[서버별 참가자 ZIP 안내](docs/PER_SERVER_PARTICIPANT_2026-12-07.md) · [참가자 접속 도구](downloads/ClassroomLive-Participant.zip)

## 최신 변경: 내부망 인증서 전용 설치 · 12명 방 · 통화 화질

- **서버 PC:** Java 포함 Windows ZIP을 전체 압축 해제하고 `ClassroomLive.exe`로 설정합니다. 현재 PC의 IP를 자동으로 채우며 바탕화면 앱으로 CMD 창 없이 서버를 켭니다.
- **참가자 PC:** 공통 `ClassroomLive-Participant.vbs` 실행 시 서버를 찾아 주소를 자동으로 채웁니다. 여러 대면 목록에서 선택하고, 검색이 막히면 주소를 직접 입력합니다. 인증서를 자동으로 가져오며 최초 신뢰 등록은 직접 승인합니다. 기존 인증서 포함 ZIP은 대체 방법입니다. 서버 앱·Java·바탕화면 바로가기는 설치하지 않습니다.
- **최초 1회 인증서:** 인터넷 없는 내부망, 도메인·공인 인증서가 없는 현재 구성에서는 각 Windows 사용자 계정에 서버 CA를 등록해야 합니다. 서버마다 CA가 다르므로 공통 인증서를 GitHub에서 배포하지 않습니다. 같은 사용자·같은 CA라면 이후에는 주소만 입력합니다.
- **방 정원:** 공유자를 포함해 최대 **12명**입니다.
- **통화 카메라:** 기본 목표 **720p·30fps**, 선택 **1080p·30fps / 360p·15fps**. 실제 캡처 크기와 송신 상한 합계를 표시하며, 통화 화질 변경 시 화면 공유 설정은 유지합니다. 해상도와 전송률은 목표·상한이며 실제 수신 화질을 보장하지 않습니다.

[인증서 전용 설치 상세](docs/CERTIFICATE_SETUP_KO.md) · [사이트의 참가자 안내](certificate.html) · [이번 변경과 검증 범위](docs/LAN12_CERTIFICATE_2026-12-07.md)

통화는 브라우저 간 mesh 방식입니다. 12명 방은 각 카메라가 최대 11개 연결로 전송되므로 PC와 네트워크 부하가 늘어납니다. 유선 연결을 권장하며, 실제 12대 PC 동시 고화질 성능은 아직 검증하지 않았습니다. 기본 720p 카메라 송신 상한 합계는 최대 16.5Mbps이며 화면 공유·오디오·통신 오버헤드는 별도입니다.

## 이번 개발의 추가 발표자료와 다른 PC 확인

[개발 추가 발표자료 PDF](docs/presentation/ClassroomLive-Development-Update-20261207.pdf) · [편집용 PowerPoint와 발표 노트](docs/presentation/ClassroomLive-Development-Update-20261207.pptx) · [다른 PC 확인 순서](docs/OTHER_PC_CHECK_2026-12-07.md)

2026-12-07 수정 기능, 통과한 검사와 남은 실제 환경 검증 과제를 8장, 약 5분 분량으로 설명합니다. 기존 소개 발표자료·대본은 별도로 유지합니다. 프로그램 소스와 서버·참가자 ZIP에는 이미 같은 날짜의 인증서 전용 배포, 12명 정원, 통화 화질 선택이 반영되어 있습니다.

소개 사이트와 자료 다운로드는 다른 컴퓨터에서 인터넷으로 열 수 있습니다. 실제 공유·통화는 서버 PC가 켜진 **같은 내부망**에서 사용하며, 참가자는 운영자가 제공한 공개 CA를 최초 1회 등록한 뒤 서버 관리 앱의 **주소 복사**로 얻은 주소로 접속합니다.

## 5분 발표자료

[발표자료 PDF](docs/presentation/ClassroomLive-Presentation.pdf) · [발표 대본 PDF](docs/presentation/ClassroomLive-Script.pdf) · [편집용 PowerPoint](docs/presentation/ClassroomLive-Presentation.pptx) · [슬라이드별 설명과 대본](docs/PRESENTATION_5MIN_KO.md)

총 8장, 5분 목표 분량입니다. 발표자료와 대본은 2026-12-02 버전으로 유지합니다. 최신 참가자 전용 설치와 12명 정원은 이 README의 최신 변경 안내를 확인하세요. Java 포함 앱, 실행한 PC의 IP 자동 입력, 최초 인증서 승인, 사용 프로그램의 역할과 검증 범위를 설명합니다.

## 프로젝트 소개

Classroom Live는 같은 교실의 사용자가 비밀번호 방에 모여 화면과 코드를 공유하는 내부망 웹 애플리케이션입니다. 서버 PC 한 대에서 Java를 실행하고, 참여자는 PC의 Chrome 또는 Edge로 접속합니다. 계정·방·대화는 교실 서버에 보관하며 영상은 공유자와 시청자 사이의 WebRTC 연결로 전달합니다.

**설치 부담을 줄이는 배포 구조와, 수업 운영에 필요한 계정·방·화면 공유 기능을 함께 구성한 프로젝트입니다.**

| 항목 | 내용 |
| --- | --- |
| 사용 환경 | PC 간 직접 통신이 허용된 교실 내부망 |
| 서버 | Windows x64 ZIP은 Temurin 21 실행 환경·keytool 포함, Java 별도 설치 불필요. 소스 빌드는 JDK 17+ |
| 클라이언트 | PC Chrome / Edge, Java 설치 불필요 |
| 방 구성 | 공유자 포함 최대 12개 동시 접속, 한 번에 한 명이 화면 공유 |
| 저장 방식 | 로컬 JSON 파일 + 메모리의 접속·화면 공유 상태 |
| 언어 | 한국어, 영어, 일본어, 중국어 간체, 베트남어 |

> 12개 접속은 코드에서 제한하는 방 정원입니다. 실제 12대 PC의 화질이나 처리 성능을 측정한 결과는 아닙니다.

## 이번 업데이트에서 달라진 점

| 작업 | 새로 사용할 수 있는 기능 |
| --- | --- |
| 입장과 이동 | 이 브라우저의 최근 방, 작은 화면에서 공유·통화·대화로 이동, 방장과 통화 참여 표시, 접속 만료 후 방 코드 다시 채우기 |
| 화면과 통화 | 손들기, 선택한 카메라·마이크 기억(선택 사항), 공유를 유지하면서 부하 줄이기, 화면·통화 연결 진단 제공 |
| 대화 | 메시지 답장과 방장 고정, 보관된 대화 검색과 일반·코드 필터, 글자 크기·전송 키 설정, 직접 복사 대안 |
| 운영 | 새 입장만 잠그기, 관리자 신규 가입 중지·재개, 관리자 조작 기록 |

[공개 기능 안내](https://breadhun0814.github.io/classroom-live-java/#latest) · [세부 설계와 검증](docs/PORTFOLIO_KO.md#최신-사용-편의-개선) · [최신 Windows ZIP](downloads/ClassroomLive-Windows.zip)

## 실행 화면

![비밀번호 방의 코드 채팅과 화면 공유 설정](docs/assets/collaboration-room-latest.png)

*실제 Java HTTPS 서버에 관리자와 예시 학생이 접속한 화면입니다. 촬영용 합성 계정·대화를 사용했으며, 영상 영역은 화면 공유 대기 상태입니다.*

<details>
<summary>로그인 화면 보기</summary>

![Classroom Live 로그인](docs/assets/login.png)

</details>

## 주요 기능

| 기능 | 구현 내용 |
| --- | --- |
| 계정과 권한 | 로컬 회원가입·로그인, 닉네임 변경, 단일 관리자, 이용 정지·복구 |
| 비밀번호 방 | 방 생성, 이름·초대 코드로 입장, 정원 확인, 방장 삭제·관리자 퇴장 처리 |
| 화면 공유 | WebRTC 직접 전송, 공유자 한 명 제한, 원본·720p·1080p·1440p와 프레임 설정 |
| 화상 통화 | 화면을 공유하면서 통화 가능. 입장 전 카메라 미리보기, 기기 선택, 듣기만 참여, 참여자별 음소거, 다시 연결 지원 |
| 화질 조절·진단 | 글자·움직임 프리셋, 코덱 선호도, 실제 전송 통계, 원본 크기 보기, 연결 진단 |
| 일반·코드 채팅 | 줄바꿈·코드 표시, 대화 검색·복사·저장, 이전 대화 불러오기, 방당 최근 1,000개 보관 |
| 운영 도구 | CA·서버 인증서와 학생 설치팩 생성, 백업·비밀번호 재설정, Swing 서버 관리 앱 |

## 시스템 구조

```mermaid
flowchart LR
    P[공유자 브라우저] <-->|HTTPS API · 채팅 · 연결 정보| S[Java HTTPS 서버]
    V[시청자 브라우저] <-->|HTTPS API · 채팅 · 연결 정보| S
    P ==>|WebRTC 화면 영상 · 시청자별 직접 연결| V
    S --> D[(로컬 JSON · 계정 / 방 / 대화)]
    A[Swing 서버 관리 앱] -->|프로세스 시작 / 종료 · HTTPS 상태 확인| S
```

- **서버와 영상 경로 분리:** Java 서버가 인증·방·채팅과 연결 정보를 처리하고, 영상은 시청자별 P2P 연결로 전송합니다. SFU와 외부 STUN/TURN 서버는 사용하지 않습니다.
- **HTTPS 폴링 기반 동기화:** `/api/rpc`로 메시지·접속자·WebRTC 신호를 조회합니다. 정상 상태의 조회 간격은 응답 처리 후 약 1.8초이며, 실패 시 4초 후 재시도합니다.
- **영속 상태와 실시간 상태 분리:** 계정·방·대화는 JSON에 저장하고, 로그인 세션·참여자·공유 상태·신호는 메모리에서 관리합니다. 서버를 재시작하면 다시 로그인하고 방에 입장해야 합니다.

## 기술 구성과 설계 포인트

| 영역 | 기술·구현 | 적용 이유와 범위 |
| --- | --- | --- |
| 백엔드 | Java 17, JDK `HttpsServer`, Java Cryptography API | 별도 웹 프레임워크·DB 서버 없이 한 PC에서 실행 |
| 프론트엔드 | HTML, CSS, Vanilla JavaScript | UI와 정적 자원을 JAR에 함께 포함해 로컬 서버에서 제공 |
| 미디어 | `getDisplayMedia`, `RTCPeerConnection`, `getStats` | 화면 캡처·브라우저 간 영상 연결·전송 상태 진단 |
| 데이터 | JSON, 임시 파일 후 교체, `FileChannel` 잠금 | 작은 교실 환경에서 데이터 보관과 동일 폴더의 중복 실행 제어 |
| 인증·요청 검사 | PBKDF2-HMAC-SHA256, Secure·HttpOnly·SameSite 쿠키, Origin 검사 | 비밀번호 해시 저장, 세션 전달, 교차 출처 요청 제한 |
| 운영 | Swing, jpackage/jlink, PowerShell, `keytool` | Java 포함 EXE, 최초 설정 창, 서버 시작·종료와 인증서·설치팩 배포 |
| 개발 검증 | Java 테스트, Node.js 24, jsdom, Playwright 촬영 | 서버/API 및 UI 흐름 확인. Node.js는 교실 실행에 불필요 |

화면 공유의 이전 응답이 새 공유 상태를 덮어쓰지 않도록 `generation`·`epoch`·연결 ID를 확인합니다. ICE 후보가 먼저 도착하면 대기열에 보관하고, 원격 설명 설정 후 적용합니다. [상세 설계와 코드 근거](docs/PORTFOLIO_KO.md)에서 더 확인할 수 있습니다.

## 실행 방법

### Windows — Java 별도 설치 없이 실행

1. [Java 포함 Windows x64 ZIP](downloads/ClassroomLive-Windows.zip)을 내려받아 사용할 폴더에 **전체 압축 해제**합니다.
2. **`ClassroomLive.exe`**를 실행합니다. Java는 `runtime/`에 포함되어 있어 인터넷 다운로드나 시스템 Java 설치가 필요 없습니다.
3. 최초 설정 창이 해당 PC의 실제 네트워크 IPv4/허용 대역을 자동으로 채웁니다. 다른 PC에서도 그 컴퓨터의 주소를 감지합니다. 포트와 관리자 계정을 확인합니다. 참여자 접속 허용을 선택했다면 Windows 관리자 권한 요청을 직접 승인합니다.
4. 바탕화면 **Classroom Live 서버** 바로가기가 생성되며 서버 관리 앱이 열립니다. 처음부터 CMD 창 없이 진행하고 이후에도 바탕화면 앱으로 실행합니다. 서버 PC의 **사이트 열기**는 로컬 주소를 사용하고, CA가 미등록이면 인증서 지문·등록 범위를 보여 준 뒤 사용자의 직접 승인으로 등록합니다.
5. 생성된 **`data/STUDENT_SETUP.zip`만** 참여자에게 전달합니다. 참여자와 서버 PC의 브라우저 사용자는 설치팩으로 CA를 등록합니다. 참여자 PC에도 Java 설치가 필요 없습니다.

Windows 10/11 x64용입니다. 실행 파일만 옮기지 말고 `app/`, `runtime/`, `scripts/`, JAR 파일을 함께 유지하세요. ARM64/32비트 배포는 포함하지 않습니다. Java 실행 환경의 출처와 라이선스는 ZIP의 `runtime-source.json`, `RUNTIME-NOTICE.txt`, `runtime/legal/`에 포함됩니다.

기존 서버 업데이트 시 먼저 종료·백업하고 새 ZIP 전체를 기존 폴더에 복사하되 **`data/`는 유지**합니다. `ClassroomLive.exe`는 기존 설정이 있으면 다시 만들지 않습니다. Windows ZIP은 내부 실행 환경을 우선 사용하며 `PATH`·`JAVA_HOME`을 변경하지 않습니다.

[설치 안내](install.html) · [서버 앱 안내](SERVER_APP_KO.md) · [Java 포함 배포 검증](docs/BUNDLED_JAVA_2026-12-02.md) · [파일 SHA-256](downloads/ClassroomLive-Windows.zip.sha256)

### 소스 빌드와 개발 검증

```powershell
java Build.java test
java --add-modules jdk.httpserver -cp "build/classes;build/test-classes" ServerTests
```

`Build.java test`는 JAR 생성과 테스트 컴파일을 수행합니다. 테스트 실행 명령은 별도로 입력해야 합니다. 전체 Java·UI·다국어 검증 절차는 [TESTING.md](TESTING.md), Ubuntu 실행은 [English 설치 안내](docs/guide-en.md)를 참고하세요.

## 검증 결과와 한계

2026-11-27 Windows 환경에서 소스 빌드, Java 백엔드·실제 HTTPS·인증서 생성 테스트, jsdom UI 통합 테스트, 다국어 안내 테스트가 통과했습니다. 서버 프로세스 관리 테스트는 자식 프로세스 출력까지 UTF-8로 지정한 조건에서 통과했습니다. 실제 Edge에서 합성 계정의 로그인·회원가입·방 생성·입장·코드 채팅도 확인했습니다.

**UI 통합 테스트의 미디어 연결은 모의 객체입니다.** 실제 여러 PC의 영상 전송 품질·코덱·대역폭·장시간 수업은 이번 작업에서 검증하지 않았습니다. [실행 환경·명령·제한을 포함한 기록](docs/VERIFICATION_2026-11-27.md)을 제공합니다.

- 학교의 PC 간 통신 차단 정책에 따라 채팅은 되지만 영상이 연결되지 않을 수 있습니다.
- 시청자가 늘면 공유자 PC의 연결 수와 송신 부하가 증가합니다. 해상도·프레임·전송 상한은 실제 품질 보장값이 아닙니다.
- JSON 저장과 동기화된 저장소 연산은 소규모 사용을 위한 구성입니다. 대규모 동시 사용·고가용성은 검증하지 않았습니다.
- 첨부파일, 영상 녹화, 교실 사설 IP를 통한 집에서의 접속은 포함하지 않습니다.

## 저장소 안내

```text
src/                 Java 서버 · 프로세스 관리 · Swing 관리 앱
public/              실제 교실 웹 앱과 다국어 UI
tests/               Java · UI 통합 · 다국어 안내 테스트
scripts/             Windows 운영 도구 · 안내/번역 동기화
docs/                포트폴리오 · 검증 기록 · 언어별 가이드
Build.java           Java 17 대상 빌드와 테스트 컴파일
ClassroomLive.jar    UI가 포함된 서버 실행 파일
ServerControl.jar    서버 관리 앱 실행 파일
index.html           GitHub Pages 포트폴리오 · 브라우저 예시 체험
portfolio.css/js     포트폴리오 디자인과 로컬 예시 UI
START_HERE.html      5개 언어 오프라인 설치 안내
```

GitHub Pages의 `index.html`은 **포트폴리오와 로컬 예시 체험**입니다. 실제 서비스는 실행 중인 교실 서버의 HTTPS 주소에서 사용합니다. 기존 5개 언어 설치 안내는 [START_HERE.html](START_HERE.html)에 보존했습니다. 개발용 `scripts/sync-guides.cjs`도 이 파일을 기준으로 서버 도움말을 갱신하므로 포트폴리오를 덮어쓰지 않습니다.

**운영 자료 보관:** `data/`, 인증서 개인 키, 계정·채팅 데이터, 실제 `java-path.txt`는 공개하지 마세요. `.gitignore`에 제외 규칙을 추가했으며, GitHub 웹 업로드에는 제외 규칙이 자동 적용되지 않습니다.

다국어 설치 안내: [한국어](docs/guide-ko.md) · [English](docs/guide-en.md) · [日本語](docs/guide-ja.md) · [简体中文](docs/guide-zh-CN.md) · [Tiếng Việt](docs/guide-vi.md)

### Java 포함 Windows ZIP 다시 만들기

Windows에서 `scripts/runtime-source.json`에 고정한 공식 Temurin JDK ZIP의 SHA-256을 확인해 준비한 후 `PACKAGE_JAVA_HOME`을 해당 JDK 폴더로 지정하고 `node scripts/package-windows.cjs`를 실행합니다. jlink로 필요한 모듈과 keytool을 포함하고 jpackage로 GUI EXE를 만듭니다. 빌드용 JDK·계정·인증서·개인 설정은 배포 ZIP에 넣지 않습니다.
