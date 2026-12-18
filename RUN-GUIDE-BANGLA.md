# AccountPulse — PC-তে Run করার Guide (Windows)

## যা লাগবে
- Windows PC
- Python 3.10 বা তার বেশি (Node.js লাগবে না — frontend pre-built আছে)
- প্রথমবার internet (Python package download হবে, ১–২ মিনিট)

## Step 1 — Python আছে কিনা check করো
1. `Win + R` চাপো, লেখো `cmd`, Enter।
2. লেখো: `python --version`
3. `Python 3.10` বা বেশি দেখালে Step 2-তে যাও।
4. না দেখালে https://www.python.org/downloads/ থেকে install করো —
   install-এর সময় **"Add python.exe to PATH"** checkbox-এ অবশ্যই টিক দাও।

## Step 2 — ZIP extract করো
1. `accountpulse.zip` download করো।
2. Right click → **Extract All** → যেমন `D:\accountpulse` ফোল্ডারে রাখো।
   (ZIP-এর ভিতর থেকে সরাসরি চালিও না, আগে extract করতেই হবে।)

## Step 3 — Run করো
1. Extract করা `accountpulse` ফোল্ডার খোলো।
2. **`run.bat`** ফাইলে double-click করো।
3. কালো window খুলবে। প্রথমবার `.venv` তৈরি + package install হবে —
   ১–২ মিনিট লাগতে পারে, window বন্ধ করো না।
4. তৈরি হলে browser নিজে থেকে খুলবে: http://localhost:8000
   (না খুললে নিজে browser-এ এই address লেখো।)

## Step 4 — Login করো
- Username: `admin`
- Password: `admin123`

Dashboard খালি দেখালে **Settings → Load sample data** চাপলে demo record
দেখতে পাবে। Real account যোগ করার আগে **Remove sample data** করে নিও।

## Step 5 — Password বদলাও (জরুরি)
1. App বন্ধ করো (কালো window-তে `Ctrl + C`, তারপর window close)।
2. `accountpulse` ফোল্ডারের `.env` ফাইল Notepad দিয়ে খোলো।
   (ফাইল না দেখালে File Explorer-এ View → Show → File name extensions চালু করো।)
3. `ADMIN_PASSWORD=admin123` বদলে নিজের password দাও।
   `SECRET_KEY=`-তে লম্বা random কিছু লেখো।
4. Save করে আবার `run.bat` চালাও।

## Gmail connect চালু করা (Google OAuth)
আজ Gmail Status Automation-এর জন্য বানানো OAuth client-টাই চলবে,
কারণ redirect URI একই। `.env` ফাইলে বসাও:

```
GOOGLE_CLIENT_ID=তোমার-client-id
GOOGLE_CLIENT_SECRET=তোমার-client-secret
GOOGLE_REDIRECT_URI=http://localhost:8000/api/oauth/callback
```

Save করে app restart করো। তারপর **Gmail Accounts → Connect** চাপলে
Google-এর consent screen আসবে। মনে রাখো: consent screen এখন Testing
mode-এ, তাই শুধু test user হিসেবে যোগ করা Gmail-ই connect হবে
(আপাতত xolvekart@gmail.com)। অন্য Gmail যোগ করতে Google Cloud
Console → OAuth consent screen → Test users-এ সেই email যোগ করতে হবে।

## প্রতিদিন চালানো / বন্ধ করা
- চালানো: `run.bat` double-click (২য় বার থেকে কয়েক সেকেন্ডেই উঠবে)।
- বন্ধ করা: কালো window-তে `Ctrl + C` অথবা window close।
- Data থাকে `data\accountpulse.db` ফাইলে — backup নিতে এই ফাইলটা
  copy করে রাখলেই হবে।

## সমস্যা হলে
- **"Python 3.10+ is required"** — Python install নেই বা PATH-এ নেই।
  Step 1 আবার করো, "Add python.exe to PATH" টিক দিয়ে reinstall করো।
- **Browser-এ "site can't be reached"** — কালো window-টা এখনো package
  install করছে, একটু অপেক্ষা করে refresh দাও। Window বন্ধ হয়ে গেলে
  আবার `run.bat` চালাও আর error লেখাটা পড়ো।
- **Port 8000 busy / address already in use** — আগের AccountPulse বা
  Gmail Status Automation window খোলা আছে। সেটা বন্ধ করে আবার চালাও
  (দুইটা app একই port ব্যবহার করে, একসাথে চলবে না)।
- **Windows SmartScreen warning** — "More info" → "Run anyway"।
- **pip install fail** — internet connection check করে আবার `run.bat` চালাও।
