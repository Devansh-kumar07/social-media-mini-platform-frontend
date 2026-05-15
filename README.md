# ConnectSphere — Angular Frontend

## 🚀 Setup Steps (Beginner Friendly)

### Step 1: Install Node.js
Download from https://nodejs.org and install (LTS version).

### Step 2: Install Angular CLI
```bash
npm install -g @angular/cli
```

### Step 3: Install project dependencies
```bash
# Open terminal in this folder (social-media-platform-angular)
npm install
```

### Step 4: Run the Angular app
```bash
ng serve
```
App will be available at: **http://localhost:4200**

---

## ⚠️ Backend Change You Need To Do (CORS Fix)

Angular runs on **port 4200**, but your backend is on **port 8080**.
Browsers block cross-origin requests unless the backend says "yes, allow 4200".

### What you need to add to `api-gateway/src/main/resources/application.yml`:

Add this **inside** the `spring.cloud.gateway` section:

```yaml
spring:
  cloud:
    gateway:
      globalcors:
        cors-configurations:
          '[/**]':
            allowedOrigins:
              - "http://localhost:4200"
            allowedMethods:
              - GET
              - POST
              - PUT
              - DELETE
              - OPTIONS
            allowedHeaders:
              - "*"
            allowCredentials: true
            maxAge: 3600
```

### Full updated section in application.yml looks like this:
```yaml
spring:
  application:
    name: api-gateway
  cloud:
    gateway:
      globalcors:
        cors-configurations:
          '[/**]':
            allowedOrigins:
              - "http://localhost:4200"
            allowedMethods: [GET, POST, PUT, DELETE, OPTIONS]
            allowedHeaders: ["*"]
            allowCredentials: true
      discovery:
        locator:
          enabled: true
          lower-case-service-id: true
      routes:
        # ... your existing routes stay the same
```

After making this change, **restart the api-gateway service**.

---

## 📋 Service Startup Order

Start services in this order:
1. **MySQL** (database must be running first)
2. **eureka-server** (service registry)
3. **api-gateway**
4. **auth-service**
5. **connectsphere-service**
6. **search-service**
7. **notification-service**
8. **media-service**

Then run: `ng serve` for Angular.

---

## 🌐 API Routes (all go through gateway at port 8080)

| Feature         | Backend URL                              |
|----------------|------------------------------------------|
| Login/Register  | http://localhost:8080/api/v1/auth/...    |
| Posts/Feed      | http://localhost:8080/api/v1/posts/...   |
| Comments        | http://localhost:8080/api/v1/comments/...|
| Likes           | http://localhost:8080/api/v1/reactions/..|
| Follow          | http://localhost:8080/api/v1/follows/... |
| Search          | http://localhost:8080/api/v1/search/...  |
| Notifications   | http://localhost:8080/api/v1/notifications/...|

---

## 🔑 Google OAuth (Optional)

If you want Google login to work:
1. Go to https://console.cloud.google.com
2. Create a project → OAuth 2.0 credentials
3. Add authorized redirect URI: `http://localhost:8081/login/oauth2/code/google`
4. Set in auth-service's application.yml:
   - `GOOGLE_CLIENT_ID` = your client id
   - `GOOGLE_CLIENT_SECRET` = your client secret

Google login is handled by the backend — Angular does not need any Google SDK.

---

## 📁 Project Structure

```
src/app/
├── services/         ← All API calls are here
│   ├── auth.service.ts
│   ├── post.service.ts
│   ├── follow.service.ts
│   ├── notification.service.ts
│   └── search.service.ts
├── guards/
│   └── auth.guard.ts  ← Protects pages that need login
├── pages/
│   ├── login/         ← Login page
│   ├── register/      ← Register page
│   ├── feed/          ← Main feed (create posts, like, comment)
│   ├── profile/       ← User profile + follow/unfollow
│   ├── search/        ← Search users and posts
│   └── notifications/ ← Notification list
├── app.module.ts      ← Registers all components
├── app-routing.module.ts ← URL → component mapping
└── app.component.ts   ← Root component (navbar)
```
