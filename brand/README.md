# Знак, логотип та іконки

Папки `public`, `src` і `docs` накладаються на корінь проєкту. `brand` потрібна лише для завантаження в BotFather і магазини, застосунок її не читає.

## Куди що

| Де видно | Файл |
|---|---|
| Аватарка бота | `brand/telegram/avatar.png` |
| Аватарка тестового бота | `brand/telegram/avatar-test.png` |
| Екран запуску mini app | `brand/telegram/splash-icon.svg` |
| Картинка в порожньому чаті та для `/newapp` | `brand/telegram/cover-640x360.png` |
| Ярлик із браузера, iPhone | `src/app/apple-icon.png`, Next.js підключає сам |
| Ярлик із браузера, Android | `src/app/manifest.ts` і `public/brand/icon-*.png` |
| Вкладка браузера | `src/app/favicon.ico`, `src/app/icon.svg` |
| Логотип в інтерфейсі | `public/brand/logo-light.svg`, у темній темі `logo-dark.svg` |
| Знак без назви | `public/brand/mark.svg`; дрібніше за 40 px `mark-small.svg` |
| Один колір | `public/brand/mark-mono.svg`, `logo-mono.svg` (бере `currentColor`) |
| Листи, презентації | `brand/logo/*.png`, прозорий фон |
| Майбутній мобільний додаток | `brand/app-stores` |

`logo-light` для світлого фону, `logo-dark` для темного.

## BotFather

1. `/mybots` → бот → Edit Bot → Edit Botpic. Надсилай саме як фото, не файлом.
2. Там же Edit Description Picture: `cover-640x360.png`.
3. `/mybots` → бот → Bot Settings → Configure Mini App → Configure Splash Screen: `splash-icon.svg`, уже файлом. Кольори фону й шапки: світла `#F2F2F6`, темна `#0E0D13`.

Екран запуску зникає після `Telegram.WebApp.ready()`. Клич його, коли перший екран уже намальований, інакше між ними блимне порожнеча.

## Правила

- Не міняй колір ковдри в знаку й не клади кольоровий знак на червоне чи строкате: бери `mark-mono`.
- Вільне місце навколо логотипа: не менше третини висоти знака.
- Клітинка мешканця в застосунку малюється з `tokens.css`, а не з цих файлів.

## Іконки інтерфейсу

У коді бери їх із `@phosphor-icons/react`, вони вже в плані. SVG у `public/icons` для всього, що поза React: листів, Figma, сайту. Усі фарбуються через `currentColor`.

| Файл | У коді | Екрани |
|---|---|---|
| `arrow-square-out.svg` | `<ArrowSquareOut />` | Wish |
| `arrow-up-bold.svg` | `<ArrowUp weight="bold" />` | BotChat, NewRecipe |
| `arrows-clockwise.svg` | `<ArrowsClockwise />` | NewTask, NewTaskRepeat |
| `basket.svg` | `<Basket />` | AddReceipt, AddRecipe, Calendar, Kitchen та ще 7 |
| `basket-fill.svg` | `<Basket weight="fill" />` | BotChat, Shopping |
| `bell.svg` | `<Bell />` | NewEvent |
| `bell-ringing-fill.svg` | `<BellRinging weight="fill" />` | Calendar |
| `book-open.svg` | `<BookOpen />` | NewRecipe, Recipe, RecipeBuy |
| `briefcase.svg` | `<Briefcase />` | Calendar, Calendars |
| `calendar-blank.svg` | `<CalendarBlank />` | AddReceipt, AddRecipe, Calendars, Kitchen та ще 9 |
| `calendar-blank-fill.svg` | `<CalendarBlank weight="fill" />` | BotChat, Calendar |
| `calendar-check.svg` | `<CalendarCheck />` | Calendars |
| `camera.svg` | `<Camera />` | AddReceipt, AddRecipe, NewItem, NewProduct та ще 1 |
| `caret-down-bold.svg` | `<CaretDown weight="bold" />` | ScanReview |
| `caret-left-bold.svg` | `<CaretLeft weight="bold" />` | BotChat, Calendars, Chore, Family та ще 11 |
| `caret-right-bold.svg` | `<CaretRight weight="bold" />` | AddReceipt, AddRecipe, Calendar, Family та ще 6 |
| `caret-up-down-bold.svg` | `<CaretUpDown weight="bold" />` | NewEvent |
| `chat-circle-text.svg` | `<ChatCircleText />` | Settings |
| `check-bold.svg` | `<Check weight="bold" />` | Main, RecipeBuy, Scan, ScanReview та ще 4 |
| `check-circle-fill.svg` | `<CheckCircle weight="fill" />` | AddReceipt, AddRecipe, Calendars, Chore та ще 9 |
| `check-square-fill.svg` | `<CheckSquare weight="fill" />` | BotChat |
| `clock.svg` | `<Clock />` | NewEvent, NewRecipe, Recipe, RecipeBuy |
| `cooking-pot.svg` | `<CookingPot />` | Calendar, Main, Shopping, Wishes |
| `cooking-pot-fill.svg` | `<CookingPot weight="fill" />` | AddReceipt, AddRecipe, Kitchen, Pantry та ще 2 |
| `export.svg` | `<Export />` | AddReceipt |
| `eye-slash.svg` | `<EyeSlash />` | NewEvent, Wish, Wishes |
| `eye-slash-fill.svg` | `<EyeSlash weight="fill" />` | Calendars |
| `gear-six.svg` | `<GearSix />` | Main |
| `gift.svg` | `<Gift />` | AddReceipt, AddRecipe, Calendar, Kitchen та ще 4 |
| `gift-fill.svg` | `<Gift weight="fill" />` | Wishes |
| `hourglass-medium.svg` | `<HourglassMedium />` | Chore, Settings |
| `link-simple.svg` | `<LinkSimple />` | AddRecipe, Calendar, Calendars, NewWish та ще 1 |
| `magic-wand.svg` | `<MagicWand />` | Week, WeekPick, WeekShop |
| `magnifying-glass.svg` | `<MagnifyingGlass />` | AddRecipe, Recipes |
| `minus-bold.svg` | `<Minus weight="bold" />` | NewEvent, NewItem, NewProduct, Recipe та ще 2 |
| `moped.svg` | `<Moped />` | Kitchen, Week, WeekPick, WeekShop та ще 1 |
| `pencil-simple.svg` | `<PencilSimple />` | AddReceipt, AddRecipe, Chore, Recipe та ще 1 |
| `plus.svg` | `<Plus />` | Kitchen, Wishes |
| `plus-bold.svg` | `<Plus weight="bold" />` | AddReceipt, AddRecipe, Calendar, NewEvent та ще 12 |
| `plus-circle-fill.svg` | `<PlusCircle weight="fill" />` | Main |
| `question-fill.svg` | `<Question weight="fill" />` | BotChat |
| `receipt.svg` | `<Receipt />` | AddReceipt, Shopping |
| `repeat.svg` | `<Repeat />` | Calendar, Chore, Main, NewEvent |
| `shuffle.svg` | `<Shuffle />` | Week, WeekPick, WeekShop |
| `tent.svg` | `<Tent />` | AddReceipt, AddRecipe, Calendar, Kitchen та ще 4 |
| `tent-fill.svg` | `<Tent weight="fill" />` | AddReceipt, BotChat, Main |
| `ticket.svg` | `<Ticket />` | NewTask, NewTaskRepeat |
| `user-plus.svg` | `<UserPlus />` | Family |
| `users.svg` | `<Users />` | NewEvent, NewTask, NewTaskRepeat |
| `x-bold.svg` | `<X weight="bold" />` | AddReceipt, AddRecipe, NewRecipe, NewWish та ще 4 |

## Картинки продуктів

`public/pictures`, 41 штука, WebP 256×256. Ключ картинки в `Product.picture` — це назва файлу без розширення.
