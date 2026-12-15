# Meri Duty

> **Android attendance and payroll app, in daily production use at a cafe.**
> Built with React Native (Expo), TypeScript and Firebase.

An attendance system that survives real use, not a demo. Staff punch in and out with a
selfie inside a GPS-defined zone; the admin gets a live dashboard, leave approvals and
automatic payroll.

### What was actually hard

| Problem | How it is handled |
| --- | --- |
| The phone loses internet | Punches and zone events are queued on the device for up to 12 hours and reconciled when the network returns |
| The phone clock can be changed | Every punch is stamped with the server's clock, never the phone's |
| People install fake GPS apps | Mock locations are detected and the punch is refused |
| Android kills background apps | Location runs as a foreground service; the app walks the user through battery settings once |
| Staff leaving early without telling anyone | Punch-out is blocked until the admin approves an early-leave request |

### Features

- Selfie-verified punch in/out, geofenced to a configurable 50–200 m zone
- Four canteen locations in one app, each with its own zone and duty hours
- Leave requests with approval, and the salary effect shown before the admin decides
- Payroll: per-day salary, half days, monthly free-leave quota, paid leave, advances
- Live map of everyone on duty; day timeline per person
- Daily and monthly reports, one tap to WhatsApp
- Over-the-air updates, so small fixes need no reinstall

### Stack

React Native (Expo) · TypeScript · Firebase Auth + Firestore · expo-location ·
expo-notifications · expo-task-manager · EAS Build

### Running it yourself

Copy `firebase.config.example.json` to `firebase.config.json` and fill in your own Firebase
project values, then publish `firestore.rules` to that project. Setup details are in the
Hinglish guide below.

---

Cafe ke staff ki attendance aur salary ke hisaab ka Android app. Ek hi APK sabke phone mein lagta hai (version 1.3.0). Cafe ka apna naam admin Settings mein likhta hai; app ka naam "Meri Duty" hai.

- **Staff**: app kholkar "Main staff hoon" se apne **Gmail (ya koi bhi email) aur password se account banata hai**, phir apni details (naam, kaam, salary, mobile, UPI ya bank account) bharta hai. Admin ke approve karne ke baad cafe ke andar bade **gol lens (aankh)** ko dabakar **Punch In** aur jaate samay **Punch Out** karta hai (dono par **selfie** lagti hai). Cafe ke zone ke bahar se attendance nahi lagti. Uske app mein neeche 4 hisse hain: **Home** (punch aur admin ka diya kaam), **Attendance** (mahine ka calendar), **Chhutti** (maangna aur jawab) aur **Salary** (hisaab aur payment QR / UPI).
- **Admin**: neeche 5 hisse hain: **Dashboard**, **Attendance**, **Chhutti**, **Payroll** aur **Aur** (Task, Report, Staff, Settings). Dashboard par har staff ka ek chhota gol dial dikhta hai (poora sunehra ring = aaya, aadha ring = half day, kaala = nahi aaya, chamakta hua = abhi duty par, laal bindi = zone ke bahar), "Dhyan dein" mein jo kaam baaki hain, aur har canteen mein kitne log aaye. Roz ki aur mahine ki report, chhutti kaat kar bani salary, advance, aur payment ke liye UPI QR ya bank details milti hain. Zaroorat ho to attendance **haath se** bhi laga sakta hai.

App khud paisa nahi bhejta. "Salary dein" dabane par admin ka apna UPI app (PhonePe, Google Pay, Paytm) rakam ke saath khulta hai, ya QR aur bank details dikhti hain. Paisa dene ke baad admin "Salary de di" ka nishan lagata hai.

## Kaise kaam karta hai

| Cheez | Kaise |
|---|---|
| Staff ka login | Staff apne **email aur password** se login karta hai. Logout karne ke baad usi email-password se wapas aa jata hai - details dobara bharni nahi padti. Password bhool jaye to login screen par **"Password bhool gaye?"** dabayein: us email par link aata hai, naya password rakhkar wahi se login. Purane app wale phone bina password ke pehle jaise chalte rehte hain; wo log out karein to admin ko ek baar "naya phone" approve karna padta hai. |
| Jaldi jaane ki ijazat | Duty khatam hone se pehle jaana ho to staff lens dabata hai: **"Ijazat lein"** khulta hai, wahan wajah likhkar bhejta hai. Admin ke phone par turant notification jata hai aur request **Chhutti** screen par aa jati hai (Dashboard ke "Dhyan dein" mein bhi). Admin **Haan** ya **Nahi** dabata hai. Haan ke bina Punch Out hota hi nahi, isliye bina bataye koi jaldi nahi ja sakta. Jawab staff ki screen par apne aap dikh jata hai. Jab tak jawab na aaye, staff request wapas bhi le sakta hai. Naye update se. |
| Pichhle din ki attendance | **Attendance** screen par din ke upar ‹ › se admin kisi bhi pichhle din par jaa sakta hai aur wahan se us din ki attendance badal sakta hai (Present, Half, Absent, Paid chhutti, time, note) - bilkul aaj ki tarah. Naye update se. |
| Staff ko roz ka hisaab | Staff ki **Salary** screen par **"Roz ka hisaab"**: har beete din ka naam ke saath "+₹516" ya "₹0" aur neeche **"Ab tak bana"** ka total. Jo din free chhutti mein gaya uspar "(free chhutti)" likha aata hai. Sab din jodkar wahi salary banti hai jo upar dikhti hai. Naye update se. |
| Bina phone wala staff | Admin "Staff" tab se jodta hai aur uski attendance khud lagata hai. |
| Zone (geofence) | Admin cafe mein khade hokar Settings mein location set karta hai. Ghera 50 se 200 meter (100 theek rehta hai). |
| Duty ka time | Settings mein duty **shuru** hone ka aur **khatam** hone ka time set hota hai. Shuru ke time (+ chhoot ke minute) ke baad aane par **Late**, khatam hone ke time se pehle Punch Out karne par **Jaldi gaye** likha aata hai. Us time tak Punch Out na kiya ho to staff ke apne phone par "Punch Out karna na bhoolein" ka notification aata hai (phone mein hi rakha jata hai, internet ke bina bhi bajta hai). Khatam ka time khali chhod dein to ye dono band. |
| Punch In / Punch Out ka time | Server ki ghadi se likha jata hai, phone ka time badalne se fark nahi padta. |
| Zone ke andar hi punch | Punch In aur Punch Out **dono** cafe ke zone ke andar se hi hote hain. Bahar se dabane par "Cafe ke andar aakar lagayein" likha aata hai. |
| Zone ke bahar | Duty ke dauran phone har thodi der mein location dekhta hai. 90 second se zyada bahar rehne par admin ko notification jata hai aur time ginna shuru hota hai. |
| Admin ko kaun se notification aate hain | Punch In, Punch Out, zone se bahar jaana, wapas aana, aur phone ki location band hone par. Bas itne hi. "Internet nahi tha" wala notification hata diya gaya hai: internet band hone par kuch nahi aata, aur jaise hi internet wapas aata hai ya staff app kholta hai, us beech ka poora hisaab (Punch In/Out, kab bahar the, kitni der) us waqt ke time ke saath apne aap aa jata hai. 12 ghante tak rukta hai. |
| Nakli GPS | Fake location app pakde jane par attendance nahi lagti aur admin ko dikhta hai. |
| Haath se attendance | Admin Attendance mein **Attendance lagayein** se sabki ek saath, ya kisi bhi din par dabakar us din ki, attendance badal sakta hai: Present, Half, Absent ya Paid chhutti. Punch In / Punch Out ka time aur note bhi likh sakta hai. |
| Salary | Ek din = mahine ki salary ÷ mahine ke din. **Sirf beet chuke din jude hain**: chalte mahine mein aaj ka aur aage ka din salary mein nahi jodte, din beetne ke saath salary badhti jati hai. Absent = 1 chhutti, half day = aadhi chhutti. Mahine ki pehli **2 chhutti ka paisa nahi katta**; usse zyada par har din ka paisa katta hai (ginti Settings mein badal sakte hain). Hafte ki chhutti, tyohaar ki chhutti aur "Paid chhutti" kabhi nahi katti. Join karne se pehle ke din nahi gine jaate. |
| Advance | Mahine ke beech mein diya paisa admin likh deta hai; wo salary mein se ghat jata hai. |
| Payment QR / UPI | Staff apne PhonePe / Google Pay / Paytm ka QR scan karke ya UPI ID likhkar jodta hai. Ye sirf admin ko dikhta hai. Admin ko salary ki rakam ke saath QR aur "UPI app kholein" milta hai. |
| Report WhatsApp par | Roz ki report aur mahine ki salary report ek tap mein WhatsApp mein likhi hui khulti hai; bas Send dabana hota hai. Settings mein number likha ho to seedha usi chat mein khulti hai, khali ho to WhatsApp poochhta hai kise bhejni hai (group ke liye). Salary slip staff ke apne number ki chat mein khulti hai. Payment list phone ke share menu se kisi bhi app mein ja sakti hai. |
| Raat 10 baje | Admin ke phone par "aaj ki report taiyaar hai" ka notification aata hai. Dabane par WhatsApp mein us din ki poori report khulti hai (time Settings mein badal sakte hain). |
| Chhutti ki request | Staff apne phone se **Chhutti maangein** dabakar pehla din aur kitne din chunta hai (ek baar mein 15 din tak, 60 din aage tak) aur chahe to wajah likhta hai. Admin ke phone par notification jata hai aur request Dashboard aur Chhutti mein aa jati hai. Admin teen mein se ek jawab deta hai: **Haan, chhutti de dein** (wo din mahine ki free chhutti mein ginte hain), **Haan, paisa na kate** (Paid chhutti, kuch nahi katta) ya **Na**. Haan karte hi un sab dino par attendance apne aap lag jati hai, isliye salary aur report khud hi sahi banti hain. Jawab staff ke app mein dikhta hai. Jab tak admin ne jawab nahi diya, staff request wapas le sakta hai. Jo din pehle se maange hue hain, unki dobara request nahi hoti. |
| Bhasha | Hinglish ya हिंदी. Har phone apni bhasha khud chunta hai. |
| Char canteen | Char canteen ek hi app mein chalti hain: **Cafeteria, Sport Complex, Delhi, Sonipat**. Settings mein har canteen ka naam aur location alag set hoti hai (location set karte waqt usi canteen ke andar khade hon). Staff form bharte waqt apni canteen chunta hai; admin ise Staff, Details badlein mein badal sakta hai. Har screen ke upar "Sabhi / Cafeteria / Sport Complex / Delhi / Sonipat" chunkar ek canteen ya sabka hisaab dekhein. Report, salary report aur payment list canteen ke hisaab se alag hisson mein banti hai. Staff kisi bhi canteen mein Punch In kar sakta hai; doosri canteen mein laga ho to list mein "Delhi, aaj Cafeteria mein" jaisa likha aata hai. Har canteen ki duty ka time alag set hota hai; chhutti aur salary ke niyam sabke liye ek hi hain. |
| Selfie attendance | Punch In aur Punch Out par aage wale camera se selfie lagti hai; selfie ke bina punch nahi hota. Admin kisi ka din kholkar dono photo dekh sakta hai. Photo chhoti karke database mein hi rakhi jati hai (alag storage ka kharcha nahi). |
| Din ka timeline aur live location | Admin kisi ka din kholta hai to upar poora din dikhta hai: Punch In, kab zone se bahar gaye, kab wapas aaye, Punch Out. "Map mein dekhein" dabane par phone ki aakhri location Google Maps mein khulti hai. Staff apna timeline Attendance mein dekhta hai. |
| Map (sab staff ek saath) | Admin ke Dashboard ya "Aur" mein **Map** kholne par ek hi map par charon canteen ke ghere aur duty par har staff ka gol nishan dikhta hai: hara = zone ke andar, laal = zone ke bahar, grey = location nahi mil rahi. Neeche naam dabane par map us staff par chala jata hai; nishan dabane par naam aur aakhri time dikhta hai. Location lagbhag har 2 minute mein aati hai. Punch Out ke baad kisi ka nishan nahi dikhta. Map ke raste ki tasveer ke liye internet chahiye (OpenStreetMap, free). 1.2.1 se. |
| App ka update | **Chhote badlav** (screen, text, hisaab) apne aap phone par aa jate hain: app khulte hi background mein utar jate hain aur "App naya ho gaya hai" dabane par ya agli baar kholne par chalu ho jate hain. **Bade badlav** ke liye nayi app file (APK) banti hai: admin use pehle apne phone mein lagata hai, phir **Settings → "Naya app sabko bhejein"** mein uska link ek baar paste karta hai. Uske baad jin phone mein purana app hai unke Home par "Naya app aaya hai → Abhi update karein" aa jata hai, aur kisi ko link bhejna nahi padta. Ye 1.2.3 se chalu hai: 1.2.3 ya 1.2.4 wale phone ko 1.3.0 ki khabar khud mil jati hai, usse purane phone mein APK ek baar haath se daalna padta hai. |
| Har canteen ka apna time | **Settings → us canteen ka card → "Is canteen ki duty ka time"** mein aane aur jaane ka time likh dein. Us canteen ke sab staff ka Late usi time se ginega, kisi ko alag se daalne ki zaroorat nahi. Khali chhodne par poore cafe wala time (Settings ke neeche) chalta hai. Naye update se. |
| Ginti par touch karke list | Dashboard, Attendance aur roz ki Report ke upar jo ginti dikhti hai (**Aaye, Bahar hain, Nahi aaye, Late, Chhutti**) - usi par ungli rakhne par un logon ke naam khul jate hain. Naam par dabane se usi aadmi ka din (selfie, timeline, location) khulta hai. Naye update se. |
| Salary: mahine ka ya roz ka hisaab | **Settings → "Salary ka hisaab"**. *Mahine ka*: jitne din beet gaye utne din ki salary, zyada chhutti par kata. *Roz ka*: jitne din aaye utne din ki salary. Ek din ki salary = mahine ki salary ÷ mahine ke din; half day aadha; "paisa na kate" wali chhutti poori milti hai; na aaye din, hafte ki chhutti aur tyohaar ka paisa nahi. Badalte hi us mahine ka hisaab bhi usi tarah ban jata hai. Naye update se. |
| Chhutti ki history | Chhutti screen mein neeche **"Pichhli chhuttiyan"**: pichhle 6 mahine ki har request - kisne maangi, kis din ki, kya wajah likhi, kya jawab mila, aur kis din maangi aur kis din jawab diya. Naye update se. |
| Chhutti ka paisa apne aap | Jawab dene se pehle hi button ke neeche likha aata hai ki kya hoga, jaise "2 din free, 3 din ka paisa katega: ₹1,161". Mahine ki free chhutti (Settings mein jitni rakhi hai) pehle lagti hai, uske baad ke din ka paisa khud kat jata hai - alag se kuchh karna nahi padta. Mahina badalte hi free chhutti phir se mil jati hai. "Haan, par paisa na kate" sirf khaas halat ke liye hai. Naye update se. |
| Ek aadmi ka poora hisaab | **Staff → naam** par dabate hi sab kuchh ek jagah: details, uski canteen ki duty ka time, is mahine kitne din aaya, half day, nahi aaya, paid chhutti, kitne din Late, zone se bahar kitna time, salary ka hisaab, advance, dena kitna baaki - aur neeche usi ki saari chhuttiyan wajah ke saath. Naye update se. |
| Task | Admin "Aur → Task" se kisi staff ko aaj ya kal ka kaam deta hai. Staff ke Home par "Aapka kaam" mein dikhta hai; "Ho gaya" dabate hi admin ko poora dikhta hai. Jo din nikal jaye aur kaam na ho, wo "Reh gaya" mein aata hai. |

### Jo baatein pehle se jaan lein

- Sirf **Android**. iPhone ke liye nahi bana.
- Staff ko app khola hua rakhne ki zaroorat **nahi** hai. Punch In karte hi phone par ek "Duty chalu hai" wala notification aata hai: wo dikhta rahe to nigrani chal rahi hai, chahe app recent wali list se hata diya ho ya phone jeb mein ho. App ko "force stop" karne par hi ye rukti hai.
- Iske liye har staff ke phone mein **ek baar** do cheezein set karni hoti hain. App khud hi "Ek baar allow kar dein" wala card dikhata hai, jisme inke button hain. Location "Hamesha allow" ke bina Punch In hota hi nahi:
  - **Location "Hamesha allow"** (Allow all the time). Sirf "app khulne par" wala option chuna to app band karte hi location band ho jati hai — yahi 1.1.3 tak sabse badi dikkat thi.
  - **Battery mein app ko na rokein.** Button dabane par phone khud poochhta hai "app ko hamesha background mein chalne dein?" — Allow dabayein. (Xiaomi, Oppo, Vivo, Realme par ye zaroori hai.)
- Location band ho jaye to 15 minute baad **staff ke apne phone par** notification aata hai: "Location band ho gayi hai". Ye phone ke andar hi set hota hai, isliye internet na ho tab bhi aata hai.
- Zone ki nigrani tabhi chalti hai jab staff ka **Location aur Internet chalu** ho. Band hone par ye chhupta nahi:
  - 15 minute tak location na mile to admin ke Attendance mein likha aata hai "location nahi mil rahi".
  - Location (ya phone) 15 minute se zyada band rahi to dobara chalu hote hi admin ko notification jati hai: kab se kab tak band rahi. Is beech staff kahan gaya, ye app nahi jaan sakta.
  - Internet 15 minute se zyada band raha to wapas aate hi notification jati hai: lagbhag kab se kab tak. Location chalu rahi ho to is beech zone se bahar jaane aur aane ka time phone note karta rehta hai, aur internet aate hi wo bhi pahunch jata hai.
  - Punch Out karne ke liye location aur internet dono chahiye, isliye din khatam hone tak ye khabar admin tak pahunch hi jati hai.
- Building ke andar GPS 20 se 50 meter idhar-udhar ho sakta hai, isliye ghera bahut chhota na rakhein.
- Staff ko pehle bata dein ki duty ke time unki location dekhi jati hai. Punch Out karne ke baad location nahi dekhi jati.
- WhatsApp par report **apne aap nahi jati**: app WhatsApp ko report ke saath kholta hai aur Send admin dabata hai. (Bina paid service ke WhatsApp par khud se message bhejna mumkin nahi hai.)
- Firebase ke Authentication mein Anonymous ka "auto clean-up" **band** hi rakhein. Chalu karne par purane staff ke phone app se bahar ho jayenge.

## Purane version se naye par aana (1.0.0 / 1.1.x se 1.3.0)

1. Pehle Firebase mein naye **niyam** lagayein: Firestore ke **Rules** tab mein is folder ki `firestore.rules` ka poora text paste karke **Publish** karein. Naye niyam purane APK ke saath bhi chalte hain, isliye ye pehle kar sakte hain. Inke bina naye app ki nayi cheezein (staff ka apna payment QR, advance, "Salary de di" ka nishan, aur 1.1.1 mein doosri canteen) nahi chalengi.
   Doosri canteen mein Punch In sirf 1.1.1 wale phone se hota hai, isliye wahan kaam karne wale har staff ke phone mein naya APK daalein.
   Pehle se set location ab "Cafeteria" ki maani jayegi. Agar wo asal mein Urban Bistro ki thi, to Settings mein dono canteen ki location dobara set karein.
   Purane staff ki canteen khaali hogi: Staff screen par unke naam ke aage "Canteen chunein" dikhega, Details badlein mein canteen chun dein.
   1.1.3 mein chhutti ki request ke naye niyam hain. Inke bina staff ke app mein chhutti wala hissa dikhta hi nahi (baaki sab chalta rehta hai), isliye ye niyam pehle laga dein.
   1.1.4 mein koi naya niyam nahi hai.
   1.2.0 mein naye niyam hain: teesri aur chauthi canteen, selfie, task aur live location. Inke bina ye charon cheezein nahi chalengi (punch, chhutti, salary pehle jaise chalte rehte hain), isliye APK se pehle niyam publish karein.
   1.2.1 se 1.2.4 tak mein koi naya niyam nahi hai. Map par nishan usi staff ka aata hai jiske phone mein 1.2.0 ya naya app hai.
   **1.3.0 mein ek naya niyam hai: "jaldi jaane ki ijazat" (earlyouts).** Ye niyam publish kiye bina wo hissa nahi chalega (baaki sab pehle jaisa chalta rahega), isliye APK se pehle niyam publish kar dein.
2. Phir naya APK banakar purane ke **upar hi install** karein (uninstall na karein). Data aur login bana rehta hai.
3. Har staff ke phone mein ek baar "Ek baar allow kar dein" wale button daba dein (Location "Hamesha allow" + Battery) aur selfie ke liye Camera allow karein.
4. 1.2.0 par aane ke baad admin **Settings** mein Delhi aur Sonipat ki location wahan khade hokar set kare. Doosri canteen ka purana naam "Urban Bistro" 1.2.2 se apne aap **Sport Complex** dikhta hai; 1.2.0 / 1.2.1 par ise Settings mein haath se badalna padta hai.
5. **1.3.0 mein app ka naam "Meri Duty" ho gaya hai**, isliye iska APK naya banta hai. 1.2.3 ya 1.2.4 wale phone par Settings ke "Naya app sabko bhejein" se khud khabar chali jayegi; usse purane phone mein APK ek baar haath se daalna padega. Purane app ke upar hi install karein - data aur login bana rehta hai, bas naam aur icon badal jata hai.
6. Staff ab **email aur password** se login karta hai. Purane phone pehle jaise chalte rehte hain (unhe kuch karne ki zaroorat nahi). Lekin koi purana phone logout kar de, to us staff ko apna email-password se naya account banana padega aur admin ko Staff screen se uska **"naya phone"** ek baar approve karna padega.
7. Admin ek baar **Settings** dekh le: "Mahine mein kitni chhutti ka paisa nahi katega" (shuru mein 2), hafte ki chhutti, report ka WhatsApp number aur bhasha. Duty **khatam** hone ka time zaroor set ho - "jaldi jaane ki ijazat" isi time se ginti hai.

## APK banane ke liye kya chahiye

Dono cheezein free hain, aur dono mein account aapko khud banana hai.

1. **Firebase project** (Google account se): data yahin rehta hai.
2. **Expo account**: yahi cloud mein APK banata hai, computer par Android Studio nahi chahiye.

### 1. Firebase

1. <https://console.firebase.google.com> par naya project banayein (Google Analytics zaroori nahi).
2. **Build → Authentication → Sign-in method**: `Anonymous` aur `Email/Password` dono chalu karein.
3. **Build → Firestore Database → Create database**: location `asia-south1 (Mumbai)`, "production mode".
4. Firestore ke **Rules** tab mein is folder ki `firestore.rules` file ka poora text paste karke **Publish** karein. (Ya: `npx firebase-tools login` ke baad `npx firebase-tools deploy --only firestore:rules --project <project-id>`.)
5. **Project settings → Your apps → Web app (`</>`)** jodein. Jo config dikhe uske 6 value `firebase.config.json` mein bharein.
6. Usi jagah **Android app** jodein, package name `com.cafeteria.attendance`. `google-services.json` download karke is folder mein rakhein. `app.json` ke `android` hisse mein ye line honi chahiye:
   ```json
   "googleServicesFile": "./google-services.json"
   ```
   (Ye notification ke liye chahiye.)

### 2. Expo se APK

```powershell
npx eas-cli login
```
```powershell
npx eas-cli init
```
```powershell
npx eas-cli build -p android --profile preview
```

Build poora hone par APK ka download link milta hai. Wahi APK sabke phone mein install karein.

Naya version banane se pehle `app.json` mein `version` aur `android.versionCode` badhayein (versionCode har baar 1 zyada). Android kam versionCode wala APK purane ke upar install nahi karta.

Notification ke liye ek baar: Firebase **Project settings → Service accounts → Generate new private key** se file lein, phir `npx eas-cli credentials` → Android → Google Service Account → **FCM V1** mein upload karein.

### 3. Pehli baar chalana

1. Admin ke phone mein app kholein → **Admin login** → **Pehli baar? Admin account banayein**. Jo pehla account banta hai wahi hamesha admin rehta hai.
   - Password bhool gaye: Admin login par email likhkar **Password bhool gaye?** dabayein. Email par naya password rakhne ka link aata hai.
   - Login email ya password badalna (1.1.2 se): **Settings → Admin account → Email ya password badlein**. Abhi wala password likhna padta hai. Naya email tab chalu hota hai jab us email par aaya link khola jaye. Uske baad app ek baar logout hota hai, phir naye email se login karein. Admin wahi rehta hai, data par koi asar nahi.
   - Naya admin account kabhi na banayein: doosra account admin nahi ban sakta.
2. Cafe ke beech mein khade hokar **Settings → location set karein**. Duty ka time, late ki chhoot, half day ke ghante, hafte ki chhutti, free chhutti ki ginti, tyohaar ki chhutti aur report ka WhatsApp number bhi yahin hai.
3. Har staff apne phone mein **Main staff hoon** dabakar form bhare.
4. Admin **Staff** tab mein request dekhkar approve kare (salary, UPI aur bank wahin theek kar sakta hai).

## Developer ke liye

```powershell
npm install
```

Naya package hamesha `npx expo install <package>` se jodein (Expo ke version se mel khata hua aata hai).

Asli Firebase ke bina computer par chalane ke liye (local emulator, Java chahiye):

```powershell
npm run emulators
```
```powershell
npx expo start --web
```

`.env.development.local` mein `EXPO_PUBLIC_USE_EMULATOR=1` hone par app local emulator se judta hai. Browser mein nakli location dene ke liye console mein `localStorage.setItem('devLocation', 'lat,lng,accuracy')`. Ye dono cheezein sirf development mein chalti hain, APK mein nahi. Emulator ke liye bane-banaye login aur staff ke namoone `tests/dev-fixtures.json` mein hain.

Test:

```powershell
npm test
```
```powershell
npm run test:rules
```
```powershell
npm run typecheck
```

`npm test` hisaab-kitaab (time, salary, chhutti, zone, report, UPI, Hindi ke shabd) check karta hai. `npm run test:rules` emulator chalu hone par database ke niyam check karta hai (koi staff apni attendance khud nahi badal sakta, doosre ka data nahi dekh sakta, waghera). Dhyan rahe: `test:rules` emulator ka saara data mita deta hai.

Browser mein jo nahi parkha ja sakta, use asli phone par dekhein: button dabane par halki thartharahat (haptics), phone jhukane par lens ka hilna aur aankh ka udhar dekhna, Android par parchhai aur rang, camera se QR scan, WhatsApp aur UPI app ka khulna, notification, aur background mein zone ki nigrani.

### Code kahan hai

- `src/lib/`: time (IST), attendance aur salary ka hisaab, zone tracker, report ka text, UPI, QR. Sirf hisaab, koi screen nahi.
- `src/lib/i18n.ts`, `src/lib/hi.ts`: bhasha. Screen par har line `t('Hinglish mein line')` se likhi jati hai aur uska Hindi `hi.ts` mein hota hai. Nayi line jodne par Hindi bhi jodein, warna `npm test` fail hoga.
- `src/data/api.ts`: Firebase se saari baat-cheet.
- `src/tracking/`: location aur duty ke dauran background mein zone ki nigrani.
- `src/push.ts`: notification.
- `src/screens/`: staff aur admin ki screen.
- `src/ui/`: app ka roop.
  - `theme.ts`: rang (obsidian + champagne), font (Mukta aur Yatra One), gradient, parchhai. Design badalna ho to pehle yahin dekhein: baaki sab inhi tokens se banta hai.
  - `motion.tsx`: animation ke chhote auzaar (dheere se upar aana, saans jaisa hilna, ginti ka chadhna, phone ke jhukav se hilna, halki thartharahat). Phone ki "animation kam karein" setting ka dhyan rakhta hai.
  - `kit.tsx`: button, card, form, sheet jaise saare tukde. 3D button dabane par neeche baithta hai.
  - `Dial.tsx`: staff ke Punch In / Punch Out wala kaala kaanch ka lens, jiski aankh duty ke time dekhti aur jhapakti hai. `DialRow.tsx`: admin ke Dashboard par chhote dial. `MonthGrid.tsx`: mahine ka calendar.
- `scripts/make-icons.mjs`: app ka icon, splash aur notification icon banata hai (`node scripts/make-icons.mjs`).
- `scripts/screenshots.mjs`: APK banaye bina screens ki tasveerein nikaalta hai. Emulator aur `npx expo start --web` chalu hon, tab `node scripts/screenshots.mjs <folder>`. Ye computer ke Chrome (ya Edge) mein phone ke size par app chalata hai aur namoone ka staff sirf local emulator mein daalta hai (shuru mein emulator khaali karke admin, dono canteen aur 5 namoone ke staff khud bana leta hai). Design badalne ke baad isi se dekhein ki sab screen theek dikh rahi hain.
- `firestore.rules`: database ke niyam (kaun kya padh/likh sakta hai).

Roop badalte samay: jis view par `backgroundImage` (gradient) ho us par ek saada `backgroundColor` bhi rakhein, `boxShadow` ke saath `elevation` na lagayein, aur animation sirf `transform` aur `opacity` par chalayein.
