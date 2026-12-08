# Wanderlust

Agent context for this repo. Application data lives in MongoDB only. This file is not a data store.

Package name in `package.json` is `airbnb-clone`. The product name is Wanderlust. It is an Express 5 + Mongoose + EJS app for property listings, reviews, and local user accounts.

- Entry: `app.js`, port `3000`
- Start: `npm start` (`node app.js`)
- Node: `22.20.0` (`engines` in `package.json`)
- Live site (no credentials): https://wanderlust-1-f4f6.onrender.com/listings

## Operating rules

1. Do not read `.env` or any file that holds secrets. Refer to env var names only.
2. Do not run git commands unless the user explicitly asks.
3. Do not add files that store application data. MongoDB is the only source of truth. Do not add JSON dumps, seed stores, or local caches as a second database.
4. Ask before major commands: installs, starting servers, migrations, and anything destructive or long-running.
5. Prefer the smallest change that solves the task.
6. Follow the conventions in this file. Do not introduce a new architecture unless the user asks.

## Conventions

Keep the existing MVC split.

- `routes/` declares HTTP paths and middleware order, then calls a controller.
- `controllers/` holds request logic and talks to models.
- `models/` holds Mongoose schemas.
- Validate input with Joi in `schema.js`. Routes use `validateListing` and `validateReview` from `middleware.js`.
- Wrap async route handlers with `utils/wrapAsync.js`.
- Pass expected failures as `utils/ExpressError.js` (`statusCode`, `message`). The error middleware in `app.js` renders `views/error.ejs`.
- Flash success and error messages. `app.js` copies `success`, `error`, and `currentUser` onto `res.locals`.
- Listing form fields are nested under `listing`. Review fields are nested under `review`.

## Request flow

1. `app.js` connects with `mongoose.connect(process.env.ATLASDB_URL)`. `dotenv` loads only when `NODE_ENV` is not `production`.
2. Middleware order: `express.urlencoded`, `method-override` (`_method`), static `public/`, `express-session`, `connect-flash`, Passport init and session.
3. Passport local strategy uses `User.authenticate()`, `User.serializeUser()`, and `User.deserializeUser()` from `passport-local-mongoose`.
4. Routers:
   - `/listings` → `routes/listing.js`
   - `/listings/:id/reviews` → `routes/review.js` (`mergeParams: true`)
   - `/users` → `routes/user.js`
5. Unhandled errors hit the error middleware and render `views/error.ejs`.

Session cookie: `httpOnly`, `secure` when `NODE_ENV === "production"`, about 7 days (`SECRET` is the session secret). `connect-mongo` is a dependency, but `app.js` does not configure a Mongo session store. Sessions use the default MemoryStore.

`app.set("trust proxy", 1)` is set for the hosted proxy.

## Models

### Listing (`models/listing.js`)

- `title` (String, required), `description`, `price`, `location`, `country`
- `image`: `{ url, filename }`
- `reviews`: ObjectId refs to `Review`
- `owner`: ObjectId ref to `User`
- `post('findOneAndDelete')`: if the deleted listing has reviews, `Review.deleteMany` removes them. `findByIdAndDelete` in the controller goes through that hook.

### Review (`models/review.js`)

- `comment` (String)
- `rating` (Number, min 1, max 5)
- `createdAt` (Date)
- `author`: ObjectId ref to `User`

### User (`models/user.js`)

- `email` (String, required, unique)
- `passport-local-mongoose` adds `username`, `hash`, and `salt`, plus `register` and the Passport helpers. The plugin is required as `passport-local-mongoose`.default.

Show listing populates `reviews.author` and `owner`.

## Routes and authorization

Middleware lives in `middleware.js`.

| Middleware | Behavior |
|---|---|
| `isLoggedIn` | If not authenticated, stores `req.session.redirectUrl = req.originalUrl`, flashes an error, redirects to `/users/login`. |
| `saveRedirectUrl` | Copies `req.session.redirectUrl` onto `res.locals.redirectUrl` before Passport runs. Mounted on `POST /users/login`. |
| `clearRedirectUrl` | Deletes `req.session.redirectUrl`. Defined, not mounted on a route. |
| `isOwner` | Loads the listing. If `listing.owner` is not `res.locals.currentUser`, flashes and redirects to `/listings/:id`. |
| `isReviewAuthor` | Same check for `review.author`. Redirects to `/listings/:id`. |
| `validateListing` / `validateReview` | Joi. On failure, `next(new ExpressError(400, messages))`. |

### Listings (`routes/listing.js`)

`/new` is registered before `/:id`.

| Method and path | Middleware | Controller |
|---|---|---|
| `GET /listings/search-suggestions?q=...` | — | `searchSuggestions` — AI suggestions for a partial query |
| `GET /listings` | — | `index` — loads all listings or applies AI-interpreted search filters, renders `listings/index.ejs` |
| `POST /listings` | `isLoggedIn`, `validateListing`, `upload.single("listing[image]")` | `createListing` — owner is `req.user._id`, image comes from `req.file` |
| `GET /listings/new` | `isLoggedIn` | `renderNewform` |
| `GET /listings/:id` | — | `showListing` |
| `PUT /listings/:id` | `isLoggedIn`, `isOwner`, `validateListing`, `upload.single("listing[image]")` | `updateListing` — drops an empty image url so a blank field does not wipe the stored image; replaces image only when `req.file` is set |
| `DELETE /listings/:id` | `isLoggedIn`, `isOwner` | `destroyListing` — `findByIdAndDelete` |
| `GET /listings/:id/edit` | `isLoggedIn`, `isOwner` | `renderEditform` — preview url inserts `/upload/w_250` |

### Reviews (`routes/review.js`)

| Method and path | Middleware | Controller |
|---|---|---|
| `POST /listings/:id/reviews` | `isLoggedIn`, `validateReview` | `createReview` — author is `req.user._id`, review id is pushed onto the listing |
| `DELETE /listings/:id/reviews/:reviewId` | `isLoggedIn`, `isReviewAuthor` | `destroyReview` — `$pull` the review id, then delete the review |

### Users (`routes/user.js`)

| Method and path | Middleware | Controller |
|---|---|---|
| `GET /users/signup` | — | `signupForm` |
| `POST /users/signup` | — | `signup` — `User.register`, then `req.login`, redirect `/listings` |
| `GET /users/login` | — | `renderLoginForm` |
| `POST /users/login` | `saveRedirectUrl`, `passport.authenticate('local', { failureFlash, failureRedirect: '/users/login' })` | `login` — redirect `res.locals.redirectUrl` or `/listings` |
| `GET /users/logout` | — | `logout` — `req.logout`, redirect `/listings` |

Authorization summary:

- Create a listing: logged in
- Edit or delete a listing: that listing's owner
- Add a review: logged in
- Delete a review: that review's author

## Uploads

`cloudconfig.js` configures Cloudinary and `multer-storage-cloudinary`. Storage folder is `wanderlust_DEV`. Allowed formats: jpeg, png, jpg. The multer field name is `listing[image]`.

Env var names only (never put values in this file or in chat):

- `ATLASDB_URL` — MongoDB connection string
- `SECRET` — session secret
- `CLOUD_NAME`, `CLOUD_API_KEY`, `CLOUD_API_SECRET` — Cloudinary
- `NODE_ENV` — `production` toggles dotenv off and the secure session cookie on
- `GEMINI_API_KEY` — Gemini API key used to interpret natural-language listing searches

## Views

EJS with `ejs-mate`. Layout: `views/layouts/boilerplate.ejs`.

- Listings: `views/listings/index.ejs`, `show.ejs`, `new.ejs`, `edit.ejs`
- Users: `views/users/login.ejs`, `signup.ejs`
- Includes: `views/includes/navbar.ejs`, `flash.ejs`, `footer.ejs`
- Error: `views/error.ejs`
- Styles and client script: `public/css/style.css`, `public/css/rating.css`, `public/js/script.js`

## UI that is not a server feature yet

The listings index loads every listing unless a search query is provided.

These exist in the templates and client script only:

- Category chips on the listings index
- GST toggle: client script swaps the nightly price for `price + 18%`, shown as `₹total (18% GST)`

`Readme.md` describes those as product features. Trust the controllers when they disagree with the README.

The navbar search submits `GET /listings?q=...`. Gemini interprets non-empty queries into keyword, city/location, country, nightly price, and average-review-rating filters, which are applied in MongoDB. AI suggestions are requested from `/listings/search-suggestions` after a 500 ms client debounce. Keep `GEMINI_API_KEY` in the deployment environment, never in source control.

## Layout of the repo

```
app.js                 Express app, session, Passport, routers, error handler
middleware.js          auth, ownership, Joi middleware
schema.js              Joi listing and review schemas
cloudconfig.js         Cloudinary + multer storage
controllers/           listings, reviews, users
models/                listing, review, user
routes/                listing, review, user
utils/                 wrapAsync, ExpressError
views/                 EJS templates
public/                css, js, images
init/                  one-off init script and sample data module (not the database)
```

`init/` is not the source of truth. Do not add another data file beside it.

## Keeping this file current

Update `AGENTS.md` when routes, models, middleware, auth rules, or these conventions change. Do not paste schemas, function bodies, secrets, or connection strings into it. If the code and this file disagree, the code wins, then fix this file.
