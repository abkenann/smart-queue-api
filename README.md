# Smart Queue API

Kiçik bir xidmət mərkəzi üçün sadə növbə idarəetmə API-si. Müştərilər növbəyə əlavə olunur, növbə ilə çağırılır, xidmət bitəndə tamamlanır və lazım olduqda növbədən silinir.

## Texnologiyalar

- **Node.js** (20+) və **Express 5**
- **PostgreSQL** (`pg` driver)
- **Swagger UI** (`swagger-ui-express`, OpenAPI 3)

## Layihə strukturu

```
db/init.sql                  # Cədvəl, enum və index
src/server.js                # Giriş nöqtəsi, DB-ni hazırlayır və serveri başladır
src/app.js                   # Express app, error handling
src/db.js                    # PostgreSQL connection pool
src/queueRepository.js       # Bütün SQL sorğuları
src/routes/queue.js          # Endpoint-lər və validasiya
src/swagger.js               # OpenAPI spesifikasiyası
scripts/concurrency-test.js  # /next üçün paralel sorğu testi
```

## Database

Bir cədvəl var: `customers`.

| Sütun          | Tip                                     | Qeyd                              |
|----------------|-----------------------------------------|-----------------------------------|
| `id`           | `SERIAL PRIMARY KEY`                    |                                   |
| `name`         | `VARCHAR(100) NOT NULL`                 |                                   |
| `status`       | `ENUM('Waiting','Serving','Completed')` | default `Waiting`                 |
| `created_at`   | `TIMESTAMPTZ NOT NULL DEFAULT NOW()`    | növbə sırası bununla təyin olunur |
| `served_at`    | `TIMESTAMPTZ`                           | çağırıldığı vaxt                  |
| `completed_at` | `TIMESTAMPTZ`                           | xidmətin bitdiyi vaxt             |

`status = 'Waiting'` olan sətirlər üçün `(created_at, id)` üzərində partial index var, ona görə növbəti müştərini tapmaq və sıranı hesablamaq sürətlidir. Cədvəl server ilk dəfə işə düşəndə `db/init.sql` ilə avtomatik yaradılır.

Növbədəki yer (`position`) ayrıca saxlanılmır, sorğu zamanı hesablanır: müştəridən əvvəl gələn `Waiting` müştərilərin sayı + 1. Belə olduqda kimsə silinəndə və ya çağırılanda heç bir sətri yeniləmək lazım gəlmir.

## API endpoint-lər

| Metod    | Endpoint                   | Təsvir                                                   |
|----------|----------------------------|----------------------------------------------------------|
| `POST`   | `/api/queue`               | Yeni müştəri əlavə edir. Body: `{ "name": "Ali" }`       |
| `GET`    | `/api/queue`               | Bütün gözləyən (`Waiting`) müştəriləri sıra ilə qaytarır |
| `GET`    | `/api/queue/{id}`          | Müştərinin məlumatı və növbədəki yeri (`position`)       |
| `POST`   | `/api/queue/next`          | Növbəti müştərini çağırır (`Waiting` → `Serving`)        |
| `POST`   | `/api/queue/{id}/complete` | Əlavə: xidməti bitirir (`Serving` → `Completed`)         |
| `DELETE` | `/api/queue/{id}`          | Müştərini növbədən silir                                 |

### Swagger

Server işləyərkən brauzerdə `http://localhost:3000/api-docs` ünvanını açın. Bütün endpoint-ləri oradan "Try it out" düyməsi ilə birbaşa test etmək olar.

### Nümunə

Sorğu: `POST /api/queue`

```json
{ "name": "Ali" }
```

Cavab: `201 Created`

```json
{
  "id": 1,
  "name": "Ali",
  "status": "Waiting",
  "createdAt": "2026-12-11T11:12:57.985Z",
  "servedAt": null,
  "completedAt": null,
  "position": 1
}
```

`position` yalnız `Waiting` statusunda olan müştəri üçün dolu olur, digər hallarda `null`-dır.

### Status kodları

- `201`: müştəri yaradıldı
- `200`: uğurlu sorğu
- `204`: müştəri silindi
- `400`: yanlış `name` və ya `id`, yaxud yanlış JSON
- `404`: müştəri tapılmadı və ya `/next` çağırılanda növbə boşdur
- `409`: `complete` çağırılan müştəri hazırda xidmətdə deyil

## Necə işə salmaq

Tələb olunur: Node.js 20+ və işləyən PostgreSQL.

1. Asılılıqları quraşdırın:

   ```bash
   npm install
   ```

2. `smart_queue` adlı database yaradın. Bunun üçün aşağıdakı üsullardan birini seçin:
   - pgAdmin-də: Databases → Create → Database, ad: `smart_queue`
   - `psql` daxilində: `CREATE DATABASE smart_queue;`
   - Terminalda: `createdb -U postgres smart_queue`. Windows-da bu əmr tanınmırsa, tam yolla işlədin: `& "C:\Program Files\PostgreSQL\<versiya>\bin\createdb.exe" -U postgres smart_queue`

3. `.env.example` faylını `.env` adı ilə kopyalayın və bağlantı məlumatlarını öz PostgreSQL ayarlarınıza uyğun yazın:

   ```bash
   cp .env.example .env
   ```

   ```
   PORT=3000
   DATABASE_URL=postgres://postgres:SIZIN_SIFRENIZ@localhost:5432/smart_queue
   ```

4. Serveri başladın:

   ```bash
   npm start
   ```

Cədvəl ilk işə salınmada avtomatik yaradılır. API `http://localhost:3000` ünvanında, Swagger UI isə `http://localhost:3000/api-docs` ünvanında açılır.

### Paralellik testi

Server işləyərkən:

```bash
npm run test:concurrency
```

Skript 20 müştəri əlavə edir, sonra eyni anda 25 `/next` sorğusu göndərir və heç bir müştərinin iki dəfə çağırılmadığını yoxlayır.

## `/next` üçün həll: eyni müştəri iki dəfə çağırılmasın

**Problem.** Sadə yanaşma belədir: əvvəlcə ən köhnə `Waiting` müştərini `SELECT` edirik, sonra onu `UPDATE` edirik. İki sorğu eyni anda gəlsə, hər ikisi `SELECT` zamanı eyni müştərini görə bilər və o müştəri iki dəfə çağırılar (race condition).

**Həll.** Seçim və yeniləmə bir transaction daxilində, sətir səviyyəsində kilidlə edilir:

```sql
BEGIN;

SELECT id FROM customers
 WHERE status = 'Waiting'
 ORDER BY created_at, id
 LIMIT 1
 FOR UPDATE SKIP LOCKED;

UPDATE customers SET status = 'Serving', served_at = NOW()
 WHERE id = $1 AND status = 'Waiting';

COMMIT;
```

- `FOR UPDATE` seçilən sətri transaction bitənə qədər kilidləyir, başqa transaction onu götürə bilmir.
- `SKIP LOCKED` sayəsində ikinci sorğu kilidli sətri gözləmir, onu ötürüb növbəti `Waiting` müştərini götürür. Növbədə başqa müştəri yoxdursa, "Queue is empty" cavabı alır.
- `UPDATE`-dəki `AND status = 'Waiting'` əlavə qorumadır.

Nəticədə iki operator eyni anda "növbəti" düyməsini bassa, biri 1-ci müştərini, digəri 2-ci müştərini alır. Heç biri gözləmir və heç kim iki dəfə çağırılmır. Kilid verilənlər bazasında olduğu üçün bu həll API-nin bir neçə instansiyası işləyəndə də düzgün işləyir. In-memory lock və ya mutex isə yalnız bir proses daxilində işləyərdi.

**Alternativlər:**
- Tək atomik sorğu: `UPDATE ... WHERE id = (SELECT ... FOR UPDATE SKIP LOCKED) RETURNING *`. Eyni prinsipdir, sadəcə bir sorğuda.
- `SERIALIZABLE` izolyasiya səviyyəsi: işləyir, amma toqquşmada transaction xəta verir və retry lazım olur.
- Optimistic locking (`version` sütunu): toqquşma olanda sorğu təkrarlanmalıdır, yüksək yükdə səmərəsizdir.
- Bütün `/next` çağırışlarını tək kilidlə sıraya salmaq (`pg_advisory_xact_lock`): düzgündür, amma operatorlar bir-birini gözləyir.