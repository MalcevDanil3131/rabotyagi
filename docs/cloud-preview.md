# Облачный стенд на Appwrite, Render и Neon

Публичный адрес Appwrite обслуживает React и передаёт `/api/*` в ASP.NET Core
через серверный обработчик. Установите Next.js, Node 24, SSR и `npm ci` / `npm run build`
в настройках сборки Appwrite. Архив ручной публикации создаёт
`pwsh -File deploy/appwrite/Prepare-Archive.ps1` после сборки `frontend`.

API собирается из `rabotyagi/Dockerfile` в Docker Web Service на Render, проверка
готовности `/healthz/ready`, порт 8080. Используйте отдельный проект Neon и базу
`rabotyagi_cloud_preview`. Сервер проверяет имя базы, имя хоста Neon и TLS с
проверкой сертификата прежде, чем подключиться к PostgreSQL.

Настройки Render:

- `ASPNETCORE_ENVIRONMENT` и `DOTNET_ENVIRONMENT` — `Production`.
- `CloudPreview__Enabled` — `true`, `CloudPreview__ProxyKey` — своя случайная строка.
- `ConnectionStrings__ProductionConnection` — строка выделенной базы с `SSL Mode=VerifyFull`.
- `RequestSecurity__AllowedOrigins__0` — точный публичный адрес Appwrite с HTTPS.
- `AllowedHosts` — адрес сервиса Render без схемы. `Demo__Enabled` — `false`.
- Для первого запуска временно включите `BootstrapAdmin__Enabled`, задайте
  `BootstrapAdmin__Email` и `BootstrapAdmin__Password`. После создания аккаунта
  удалите эти три значения и пересоберите сервис. Не публикуйте реквизиты в Git.

В Appwrite установите `RABOTYAGI_API_ORIGIN` (HTTPS-адрес сервиса Render) и
`RABOTYAGI_PROXY_KEY` (тот же ключ, переменная с флагом Secret). По прямому адресу
Render методы API закрыты для запросов без ключа. Файлы отчётов хранятся в отдельной
таблице PostgreSQL. Ключи сессий хранятся в той же выделенной базе. Настройки обычных
установок по умолчанию сохраняют свои каталоги для фото и ключей.

Для запуска приложения на облачной базе ей требуется миграция
`20261211134159_CloudPreviewPersistence`. Режим облачного тестирования использует
выделенную БД и включает обычный шаг миграций при старте. К основной базе
миграцию применять только в рамках отдельного согласованного обновления.

Render Free засыпает при простое. Первый запрос может показать сообщение о запуске
сервера, его можно повторить через минуту. Бесплатная PostgreSQL ограничена 1 ГБ,
поэтому этот режим рассчитан на тестовые заявки и небольшое количество фотографий.
Лимит запросов проксированных клиентов общий, блокировки отдельных аккаунтов сохраняются.
