# 참가자 PC: 인증서만 설치하기

인터넷 없는 내부망에서 도메인·공인 인증서 없이 화면 공유·화상통화를 쓰는 현재 구성에서는 각 참가자 PC에 서버 CA를 처음 한 번 등록합니다. 이후에는 Chrome/Edge에서 서버 주소를 입력해 접속합니다. 참가자에게 Java나 서버 앱은 필요 없습니다.

## 파일 전달 없이 직접 받는 방법

최신 [참가자 접속 도구](../downloads/ClassroomLive-Participant.zip)의 `Connect-To-Server.vbs`를 실행하고 서버 앱의 **접속정보 복사**로 받은 주소와 지문을 붙여넣습니다. 인증서를 직접 가져와 검증한 뒤 사용자 승인을 받아 등록하고 사이트를 엽니다. 이미 같은 CA를 신뢰하면 다시 등록하지 않습니다. [직접 다운로드 안내](DIRECT_CONNECT_2026-12-07.md)를 참고하세요.

## 사이트에서 등록 도구만 받는 경우

[등록 도구 ZIP — 인증서 별도](../downloads/ClassroomLive-Participant.zip)에는 직접 다운로드용 Connect-To-Server.vbs와 파일 등록·제거용 도구가 들어 있습니다. **인증서는 들어 있지 않습니다.** 전체 압축 해제 후 `Install-Certificate.vbs`를 실행하고 운영자에게 별도로 받은 `classroom-ca.crt`를 선택해 지문을 확인합니다. 운영자가 `CERTIFICATE_SETUP.zip`을 전달했다면 도구와 해당 CA가 함께 있으므로 이 공개 도구를 추가로 받을 필요가 없습니다.

## 인증서 등록이 필요한 정확한 이유

브라우저의 [카메라·마이크](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia), [화면 공유](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia)는 신뢰할 수 있는 HTTPS 환경에서 사용하는 기능입니다. 공개 사이트는 보통 브라우저가 이미 신뢰하는 기관의 인증서를 사용합니다. 현재 내부망 서버는 자체 CA를 사용하므로 각 PC가 그 발급자를 신뢰하도록 처음 한 번 등록합니다. `ERR_CERT_AUTHORITY_INVALID`는 발급자를 신뢰하지 않는다는 뜻입니다.

등록하면 그 CA가 발급한 인증서를 신뢰하게 됩니다. 기기 사용 동의를 대신하지는 않으므로 카메라·마이크 권한과 공유할 화면 선택은 별도로 진행합니다.

## 운영자가 준비할 것

1. 최신 Windows ZIP을 전체 압축 해제해 서버를 설정합니다. 기존 서버는 `data`를 유지한 채 앱 전체를 업데이트합니다.
2. 서버 관리 앱의 **참가자 ZIP 저장**을 눌러 `ClassroomLive-Participant-Setup.zip`을 저장합니다. 해당 서버의 공개 CA와 등록 도구가 함께 들어 있습니다. 이전 앱에서는 **인증서만 배포**로 만든 `data/CERTIFICATE_SETUP.zip`을 사용합니다.
3. **이 ZIP만** USB나 내부 파일 공유 등으로 전달합니다. `주소 복사`로 복사한 접속 주소와 CA SHA-256 지문도 별도로 확인해 주세요. 지문은 ZIP의 `READ_ME.txt`와 서버의 공개 CA에서 확인할 수 있습니다.

서버마다 인증서가 다르므로 GitHub의 공통 인증서로 대체하지 않습니다. `data/tls` 전체, `.p12`, 암호 파일, 회원 데이터는 전달하지 않습니다.

## 참가자 설치 순서

1. 운영자가 준 `ClassroomLive-Participant-Setup.zip` 또는 `CERTIFICATE_SETUP.zip`을 전체 압축 해제합니다.
2. `Install-Certificate.vbs`를 더블 클릭합니다. CMD 창 없이 확인 창이 열립니다.
3. 운영자에게 별도로 확인한 SHA-256과 비교하고 등록을 직접 승인합니다. Windows 확인 창이 뜨면 직접 승인합니다.
4. Chrome/Edge의 모든 창을 닫고 다시 열어 운영자가 알려 준 `https://서버IP:포트/`에 접속합니다.

현재 Windows 사용자 계정의 **신뢰할 수 있는 루트 인증 기관**에 그 서버의 공개 CA만 등록합니다. 이 CA가 발급한 인증서를 신뢰하게 되므로 확인한 원본만 설치하세요. 서버 앱·Java·바탕화면 바로가기는 설치하지 않습니다. 등록 취소 시 변경하지 않습니다.

Windows 10/11용입니다. 회사·학교 정책으로 제한되면 담당자에게 요청하세요. VBS 실행만 제한되면 `classroom-ca.crt`의 인증서 설치 마법사에서 현재 사용자 → 신뢰할 수 있는 루트 인증 기관을 직접 선택할 수 있습니다. Firefox는 별도 신뢰 정책 확인이 필요합니다.

## 재등록과 제거

- 같은 PC·Windows 사용자·서버 CA면 매번 설치할 필요가 없습니다.
- PC·Windows 사용자·서버 CA가 바뀌면 다시 등록합니다.
- 서버 IP만 바뀌고 CA가 같으면 새 주소를 받아 접속합니다.
- `Remove-Certificate.vbs`에서 확인 후 **그 ZIP에 담긴 CA만** 현재 사용자 저장소에서 제거합니다.

기존 `STUDENT_SETUP.zip`은 인증서 등록과 접속 바로가기를 함께 준비하는 이전 방식으로 계속 제공합니다. **인증서만 필요한 참가자는 `CERTIFICATE_SETUP.zip`을 사용하세요.**

## 공개되는 ZIP 구성

| 파일 | 역할 |
| --- | --- |
| `classroom-ca.crt` | 해당 서버의 공개 CA |
| `certificate.json` | 인증서 SHA-256·접속 주소 |
| `Install-Certificate.vbs` | 명령 창 없이 등록 확인 창 열기 |
| `Remove-Certificate.vbs` | 해당 CA 제거 확인 창 열기 |
| `Install-Certificate.ps1` | 지문·유효기간·CA 검사, 사용자 승인 후 등록/제거 |
| `READ_ME.txt` | 오프라인 한국어 안내 |

인터넷 연결이나 외부 다운로드를 사용하지 않습니다. `-CheckOnly` 검증 모드는 인증서 저장소를 변경하지 않습니다.
