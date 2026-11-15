# Setting up the shared library (Supabase + Google sign-in)

About 30 minutes, once. You need a Google account and the name of your GitHub account (the site lives at
`https://<github-user>.github.io/<repo>/`). Everything here is free.

Words used below:
- **project ref**: the short id of your Supabase project, the part before `.supabase.co` in its address
  (for example `abcdefghijklmnop`).
- **<github-user>**: your GitHub user name. **<repo>**: the repository name the site is published from.

Keep two browser tabs open: one for Supabase, one for Google Cloud.

---

## 1. Create the Supabase project

1. Go to https://supabase.com and sign in (the "Continue with GitHub" button is easiest).
2. **New project**. Fill in:
   - Name: `KomuzLab`
   - Database password: press **Generate a password** and save it in your password manager. The app never uses it.
   - Region: **Central EU (Frankfurt)**, the closest to Kyrgyzstan.
   - Plan: **Free**.
3. **Create new project** and wait a minute or two until it says it is ready.

Note: free projects go to sleep after about a week with no visits. If that happens, open the project in Supabase and
press **Restore**.

## 2. Create the tables

1. In the left menu open **SQL Editor**, then **New query**.
2. Open `supabase/schema.sql` from the KomuzLab folder in a text editor, select all, copy, and paste it into the editor.
3. Press **Run**. Supabase may stop and warn about a **destructive operation** (the file replaces its own rules
   when run again). That is expected: press **Run this query**.
4. It should end with "Success. No rows returned". Running it again later is safe (it updates what is there).

## 3. Check that it works

1. **New query** again, paste all of `supabase/test-queries.sql`, press **Run** (and **Run this query** if it
   warns about a destructive operation: the test deletes its own pretend people at the end).
2. You get a table of 34 checks. Every row should start with **PASS**.
   If any says FAIL, copy the whole table and send it to me.
   The test makes five pretend people and a few songs and deletes them again at the end, so nothing stays behind.

## 4. Google sign-in: the Google side

1. Go to https://console.cloud.google.com and sign in with your Google account.
2. At the top, open the project picker, **New project**, name it `KomuzLab`, **Create**, and make sure it is selected.
3. In the search bar type **OAuth consent screen** and open it (Google may call this area **Google Auth Platform**).
   - Press **Get started** (or **Configure consent screen**).
   - App name: `KomuzLab`. User support email: your email.
   - Audience / User type: **External**.
   - Contact email: your email. Agree to the policy, **Create**.
   - Under **Data access** (or **Scopes**), add only `.../auth/userinfo.email`, `.../auth/userinfo.profile` and
     `openid`. Nothing else. These do not need a Google review.
   - Under **Branding**, in **Authorised domains**, add `<project-ref>.supabase.co` (and `<github-user>.github.io`
     if Google asks for the app's home page domain).
   - Under **Audience** press **Publish app** so that anyone (not only test users you list) can sign in.
4. Open **Clients** (or **Credentials → Create credentials → OAuth client ID**):
   - Application type: **Web application**. Name: `KomuzLab web`.
   - **Authorised JavaScript origins** - add both:
     - `https://<github-user>.github.io`
     - `http://localhost:5174`
   - **Authorised redirect URIs** - add exactly one:
     - `https://<project-ref>.supabase.co/auth/v1/callback`
       (Supabase shows this exact address on its Google page in step 5; you can copy it from there.)
   - **Create**. Google shows a **Client ID** and a **Client secret**. Keep this window open for the next step.

## 5. Google sign-in: the Supabase side

1. In Supabase open **Authentication → Sign In / Providers** (on some screens: **Providers**), find **Google**.
2. Turn it on. Paste the **Client ID** and **Client secret** from Google. **Save**.
3. On the same page, open **Email** and turn it **off** (KomuzLab signs in with Google only), and make sure
   **Allow anonymous sign-ins** (under **Authentication → Sign In / Providers**, at the top) stays **off**. **Save**.
4. Open **Authentication → URL Configuration**:
   - **Site URL**: `https://<github-user>.github.io/<repo>/`
   - **Redirect URLs** - add both:
     - `https://<github-user>.github.io/<repo>/**`
     - `http://localhost:5174/**`
   - **Save**.

## 6. Connect the site to Supabase

1. In Supabase open **Project Settings → API** (on newer screens: **Project Settings → Data API** for the URL and
   **API Keys** for the key).
2. Copy the **Project URL** (`https://<project-ref>.supabase.co`).
3. Copy the **anon public** key: the long one that starts with `eyJ`. On newer screens it is under
   **API Keys → Legacy API keys** (the tab may be called "Legacy anon, service_role API keys"). Use this one, not the
   newer "publishable" key (`sb_publishable_...`); the app's Supabase library version expects the `eyJ` key.
4. In the KomuzLab folder, copy `site-config.example.json` to a new file named `site-config.json` (next to
   `komuzlab.html`; the site build puts it next to `index.html`) and fill in the two values:

   ```json
   {
     "supabaseUrl": "https://<project-ref>.supabase.co",
     "supabaseAnonKey": "<the anon public key>"
   }
   ```

About the keys:
- The **anon** key is meant to be public. Every visitor's browser gets it; it only lets people do what
  the rules in `schema.sql` allow (read shared songs, and change only their own things once signed in). It is fine for
  it to be in the site and on GitHub.
- The **service_role** key (it also starts with `eyJ`, so check the label) and any **secret** key (`sb_secret_...`) skip all those rules. **Never** put it in
  `site-config.json`, the site, GitHub, or a message. KomuzLab does not need it at all.

## 7. Make yourself the admin

1. Open the site and **Sign in with Google** once (this creates your profile).
2. In Supabase **SQL Editor → New query**, paste this line with your Google email, and **Run**:

   ```sql
   update public.profiles set is_admin = true where id = (select id from auth.users where email = 'you@gmail.com');
   ```

   It should say "Success. No rows returned" (that is normal for a change). To check it worked, run:

   ```sql
   select display_name, is_admin from public.profiles where id = (select id from auth.users where email = 'you@gmail.com');
   ```

   You should see your name and `is_admin` = **true**. (If no row appears, sign in on the site first and run the
   update again.) Reload the site: the admin view appears in the menu.
   (Nobody can make themselves admin from the site; only this editor can.)

## Done

- Sign in on the site, publish a song, search for it in **Shared library**.
- To remove someone's account by hand: Supabase **Authentication → Users → ⋯ → Delete user** (their songs, shelves,
  favourites and reports go with it).
