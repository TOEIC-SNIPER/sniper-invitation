# 토로의 초대장

압축을 풀고 index.html, style.css, app.js, levels.js, config.js, envelope.webp, invitation-reference.webp, audio, sound 폴더를 GitHub 저장소 루트에 올립니다. Vercel에서 Framework Preset은 Other, 별도 빌드 명령 없이 배포합니다.

진행 순서: 봉투 인장 또는 안내 문구를 누르면 개봉음(audio/00.mp3)과 함께 봉투가 열리고 토로가 나타납니다. 토로가 완전히 나타나면 스피치(audio/speech.mp3)를 들려줍니다. 스피치가 끝나면 슬픈 눈망울을 보인 뒤 효과음(audio/vanish.mp3)과 함께 빛으로 사라지고, "클릭하시면 앱에 담긴 이야기를 들으실 수 있습니다." 문구가 한 글자씩 나타납니다. 문구를 누르면 약 1.5초 뒤 Stephanie 내레이션(audio/narration.mp3, 16분 37초)이 스트리밍으로 재생되고, 배경에 느린 빛 번짐이 흐릅니다. 재생 중 가운데 빛은 narration-levels.json(내레이션 음량, 초당 10프레임)을 읽어 목소리에 맞춰 숨쉽니다. 재생 3분(app.js의 LANDING_AT = 180)이 되면 "클릭하시면 랜딩 페이지로 연결됩니다." 문구가 나타나 끝까지 남고, 누르면 랜딩 페이지로 이동합니다.

마이크와 음성 인식은 사용하지 않습니다. 브라우저가 마이크 허용을 묻지 않습니다.

토로가 말하는 동안의 숨쉬기는 levels.js의 스피치 음량 데이터(초당 25프레임)에서 음절 박자를 읽어 맞춥니다. 스피치 파일을 바꾸면 levels.js도 새 음원 기준으로 다시 만들어야 합니다.

소개 페이지 주소는 config.js의 landingUrl에서 바꿉니다. 현재 주소는 https://toeic-sniper-landing.vercel.app 입니다.

기기가 소리 자동재생을 막으면 스피커 버튼이 나타나며, 누르면 이어서 재생됩니다. 출력 음량은 기기의 미디어 음량으로 조절합니다.
