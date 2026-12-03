# Сборка `FORMIS Admin` на iPhone (`.ipa` для ESign)

Мобильная версия использует **те же самые таблицы Google Sheets и тот же бэкенд `Admin.gs`**, что и программа на ПК. Ничего дополнительно настраивать в таблицах не нужно.

Внутри проекта уже готово:
- Нативная оболочка на **Swift + WKWebView + iOS Keychain** (`ios/`), которая шифрует сессию в связке ключей iPhone и даёт тактильный отклик (Haptics).
- Мобильный интерфейс под iPhone (`src/renderer/css/mobile.css`): нижний таб-бар, safe-area под чёлку / Dynamic Island, карточки заказов вместо широких таблиц и шторки снизу.
- Автоматическая сборка `.ipa` в облаке GitHub ([.github/workflows/build-ios-ipa.yml](./.github/workflows/build-ios-ipa.yml)).

---

## Пошагово: как получить `.ipa` и поставить через ESign

### Шаг 1. Создай приватный репозиторий на GitHub
1. Зайди на [github.com/new](https://github.com/new).
2. Назови репозиторий, например, `formis-admin`.
3. Обязательно выбери **Private** (приватный), ничего больше не отмечай (без README и `.gitignore`) и нажми **Create repository**.

### Шаг 2. Залей проект с компьютера на GitHub
Открой терминал PowerShell в папке `d:\PROJECTS\formis-manage-prog` и выполни команды по очереди (замени ссылку в 4-й команде на свою со страницы GitHub):

```powershell
git init
git add .
git commit -m "FORMIS Admin desktop + iOS"
git branch -M main
git remote add origin https://github.com/ТВОЙ_НИК/formis-admin.git
git push -u origin main
```

### Шаг 3. Дождись сборки `.ipa` (запускается сама!)
1. Сразу после `git push` открой свой репозиторий на GitHub и перейди во вкладку **Actions** сверху.
2. Там уже будет крутиться задача **Build iOS IPA (ESign)** (занимает ~1.5–2 минуты).
   *(Также в любой момент можно нажать слева **Build iOS IPA (ESign)** → **Run workflow**, чтобы пересобрать вручную.)*

### Шаг 4. Скачай `FORMIS-Admin.ipa` на iPhone
Когда галочка в **Actions** станет зелёной, скачать `.ipa` на айфон можно двумя способами:
- **Способ А (сразу чистый `.ipa`):** зайди на главную страницу своего репозитория на GitHub с телефона → раздел **Releases** (`FORMIS Admin iOS (ESign IPA)`) → скачай файл **`FORMIS-Admin.ipa`**.
- **Способ Б (из вкладки Actions):** открой завершённый билд во вкладке **Actions** → в самом низу в блоке **Artifacts** нажми **`FORMIS-Admin-IPA`**. Скачается архив `.zip` — нажми на него один раз в приложении **Файлы (Files)** на айфоне, и рядом появится готовый **`FORMIS-Admin.ipa`**.

### Шаг 5. Подпиши и установи в ESign
1. Открой **ESign** на iPhone.
2. Нажми **три точки (`...`)** в правом верхнем углу → **Import** → выбери скачанный **`FORMIS-Admin.ipa`**.
3. Перейди во вкладку **Apps (Приложения)** в ESign → нажми на **FORMIS Admin** → **Signature (Подписать)**.
4. Нажми **Signature** со своим сертификатом, а после подписи нажми **Install (Установить)**.

### Шаг 6. Первый вход на iPhone
1. Открой **FORMIS Admin** на домашнем экране iPhone.
2. Нажми **Apps Script Endpoint**, вставь ту же самую `/exec` ссылку твоего Google Apps Script и нажми **Save Endpoint**.
3. Введи свой логин, пароль и 4-значный код из Telegram — откроются все твои заказы, тикеты и контент!
