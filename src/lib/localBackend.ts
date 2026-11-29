import type {
  CategoryItem,
  ContentSubmissionItem,
  CourseDetail,
  CourseLevel,
  CourseSummary,
  DiscountCodeItem,
  InstructorApplication,
  InstructorStatus,
  LessonAttachmentItem,
  ModerationStatus,
  NewsArticle,
  OrderRecord,
  OrderStatus,
  PlatformSettings,
  PublicUser,
  SubmissionType,
  UserRole,
} from "../types";
import { generateSlug } from "../utils/formatters";
import {
  calculateCartTotals,
  validateDiscountEligibility,
} from "../utils/pricing";
import {
  DEFAULT_PLATFORM_SETTINGS,
  mergePlatformSettings,
} from "../utils/themeSettings";
import {
  isBase64DataUrl,
  uploadCourseAssetToSupabase,
} from "./supabaseStorage";
import {
  approveOrUpdateInstructorInSupabase,
  deleteSupabaseNews,
  deleteSupabaseReview,
  fetchAllSupabaseInstructors,
  fetchAllSupabaseNews,
  fetchAllSupabaseOrders,
  fetchAllSupabaseReviews,
  fetchAllSupabaseUsers,
  fetchSupabaseInstructorByUserOrEmail,
  fetchSupabaseOrdersByEmail,
  fetchSupabaseReviewsByCourse,
  fetchSupabaseUserByEmail,
  fetchSupabaseUserById,
  generateUuid,
  insertSupabaseInstructor,
  insertSupabaseNews,
  insertSupabaseOrder,
  insertSupabaseReview,
  insertSupabaseUser,
  mapSupabaseOrderToOrderRecord,
  mapSupabaseUserToPublicUser,
  mergeEnrolledCourses,
  normalizeEnrolledCourses,
  normalizeRole,
  resolveInstructorApprovalState,
  updateSupabaseNews,
  updateSupabaseOrderStatus,
  updateSupabaseReviewStatus,
  updateSupabaseUserByEmail,
  updateSupabaseUserById,
  type SupabaseUserRow,
} from "./supabaseStore";
import {
  deleteSupabaseCategory,
  deleteSupabaseCourse,
  deleteSupabaseDiscountCode,
  fetchAllSupabaseCategories,
  fetchAllSupabaseCourses,
  fetchAllSupabaseDiscountCodes,
  fetchAllSupabaseSubmissions,
  fetchSupabaseSiteSettings,
  isCoursePubliclyVisible,
  normalizeModerationStatus,
  saveSupabaseSiteSettings,
  upsertSupabaseCategory,
  upsertSupabaseCourse,
  upsertSupabaseDiscountCode,
  upsertSupabaseSubmission,
  type SupabaseCourseRow,
} from "./supabaseAdminSync";
import {
  computeCourseRatingStats,
  deleteSupabaseCourseReview,
  fetchAllSupabaseCourseReviews,
  fetchSupabaseCourseReviewsByCourse,
  insertSupabaseCourseReview,
  normalizeReviewStatus,
  updateSupabaseCourseReviewStatus,
} from "./courseReviews";
import { dispatchRealtimeUpdate } from "./realtimeSync";
import {
  BANNED_ACCOUNT_MESSAGE,
  isAdminIdentity,
  isCourseOwnedByInstructor,
  isUserBannedRecord,
} from "./accessControl";
import { pruneDeletedCourseFromLocalLearningPaths } from "./learningPathsSync";

export const DB_STORAGE_KEY = "codeacademy_db_v1";
export const SETTINGS_STORAGE_KEY = "codeacademy_platform_settings_v1";
export const DELETED_COURSE_IDS_KEY = "codeacademy_deleted_course_ids_v1";
export const AUTH_TOKEN_KEY = "codeacademy_auth_token";
export const SESSION_USER_KEY = "codeacademy_session_user_v1";

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function createMemoryStorage(): StorageAdapter {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

const fallbackMemoryStorage = createMemoryStorage();

export function getDefaultStorage(): StorageAdapter {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Fallback when localStorage is unavailable
  }
  return fallbackMemoryStorage;
}

export interface DbUser {
  id: string;
  name: string;
  email: string;
  username?: string | null;
  passwordHash: string;
  role: UserRole;
  phone: string | null;
  bio: string | null;
  isActive?: boolean;
  isBanned?: boolean;
  isEmailVerified?: boolean;
  instructorStatus?: InstructorStatus | null;
  createdAt: string;
}

export interface DbLesson {
  id: string;
  title: string;
  duration: string;
  videoUrl: string;
  isFree: boolean;
  position: number;
  summary: string;
  codeSnippet: string;
  attachments?: LessonAttachmentItem[];
}

export interface DbChapter {
  id: string;
  title: string;
  position: number;
  lessons: DbLesson[];
}

export interface DbCourse {
  id: string;
  title: string;
  slug: string;
  shortDesc: string;
  description: string;
  thumbnail: string;
  previewVideoUrl: string;
  price: number;
  discountPrice: number | null;
  fullAccess?: boolean;
  instructorSharePercent?: number;
  instructorDiscountPercent?: number;
  instructorId?: string | null;
  instructorEmail?: string | null;
  level: CourseLevel;
  duration: string;
  prerequisites: string;
  language: string;
  instructorName: string;
  instructorTitle: string;
  instructorBio: string;
  isPublished: boolean;
  isFeatured: boolean;
  moderationStatus?: ModerationStatus;
  rejectionReason?: string | null;
  studentsCount: number;
  rating: number;
  categoryId: string;
  chapters: DbChapter[];
  createdAt: string;
  updatedAt: string;
}

export interface DbEnrollment {
  id: string;
  userId: string;
  courseId: string;
  createdAt: string;
}

export interface DbOrderItem {
  id: string;
  courseId: string;
  price: number;
}

export interface DbOrder {
  id: string;
  orderNumber: string;
  userId: string;
  totalAmount: number;
  discountAmount: number;
  finalAmount: number;
  status: OrderStatus;
  paymentRef: string | null;
  couponCode: string | null;
  items: DbOrderItem[];
  createdAt: string;
}

export interface DbReview {
  id: string;
  rating: number;
  comment: string;
  userId: string;
  userName?: string;
  authorRole?: UserRole;
  courseId: string;
  status?: "PENDING" | "APPROVED" | "REJECTED";
  createdAt: string;
}

export interface DatabaseSchema {
  users: DbUser[];
  categories: CategoryItem[];
  courses: DbCourse[];
  enrollments: DbEnrollment[];
  orders: DbOrder[];
  reviews: DbReview[];
  discountCodes: DiscountCodeItem[];
  instructors: InstructorApplication[];
  news: NewsArticle[];
  contentSubmissions: ContentSubmissionItem[];
  settings: PlatformSettings;
}

export function createId(prefix: string): string {
  try {
    if (typeof globalThis !== "undefined" && globalThis.crypto?.randomUUID) {
      return `${prefix}_${globalThis.crypto.randomUUID().slice(0, 12)}`;
    }
  } catch {
    // Fallback
  }
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36).slice(-4);
  return `${prefix}_${ts}${rand}`;
}

export function hashPasswordSync(password: string): string {
  const input = `codeacademy_salt_2026:${password}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2 ^ code, 0x85ebca6b);
  }
  return `ca_${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
}

export function verifyPasswordSync(password: string, storedHash: string): boolean {
  return hashPasswordSync(password) === storedHash;
}

export function toPublicUser(user: DbUser): PublicUser {
  const isBanned = isUserBannedRecord({
    id: user.id,
    email: user.email,
    role: user.role,
    isBanned: user.isBanned,
    isActive: user.isActive,
  });
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    username: user.username ?? null,
    role: user.role,
    phone: user.phone,
    bio: user.bio,
    isActive: !isBanned,
    isBanned,
    isEmailVerified: Boolean(user.isEmailVerified),
    instructorStatus: user.instructorStatus ?? null,
    createdAt: user.createdAt,
  };
}

export function signLocalToken(userId: string): string {
  return `local_tok_${userId}`;
}

export function parseLocalTokenUserId(token: string | null | undefined): string | null {
  if (!token) return null;
  const trimmed = token.replace(/^Bearer\s+/i, "").trim();
  if (!trimmed.startsWith("local_tok_")) return null;
  const userId = trimmed.slice("local_tok_".length).trim();
  return userId || null;
}

export const ADMIN_EMAIL = "mehrshadruhi87@gmail.com";
const ADMIN_PASSWORD_HASH = hashPasswordSync("mmnn8787");

export function authenticateAdminLogin(
  email: string,
  password: string,
  db: DatabaseSchema
): DbUser {
  const normalized = String(email).toLowerCase().trim();
  if (normalized !== ADMIN_EMAIL) {
    throw new LocalApiError(
      "دسترسی به پنل مدیریت فقط با ایمیل مجاز مدیر امکان‌پذیر است.",
      403
    );
  }
  if (hashPasswordSync(String(password)) !== ADMIN_PASSWORD_HASH) {
    throw new LocalApiError("رمز عبور مدیر سیستم اشتباه است.", 401);
  }

  let adminUser = db.users.find(
    (u) => u.email.toLowerCase() === ADMIN_EMAIL && u.role === "ADMIN"
  );
  if (!adminUser) {
    adminUser = {
      id: "usr_admin_1",
      name: "مهرشاد روحی",
      email: ADMIN_EMAIL,
      passwordHash: ADMIN_PASSWORD_HASH,
      role: "ADMIN",
      phone: "09102554874",
      bio: "مدیر سیستم و توسعه‌دهنده کدآکادمی",
      createdAt: new Date().toISOString(),
    };
    db.users.unshift(adminUser);
  }
  return adminUser;
}

export function buildSeedData(): DatabaseSchema {
  const now = "2026-11-01T10:00:00.000Z";

  const adminUser: DbUser = {
    id: "usr_admin_1",
    name: "مهرشاد روحی",
    email: ADMIN_EMAIL,
    passwordHash: ADMIN_PASSWORD_HASH,
    role: "ADMIN",
    phone: "09102554874",
    bio: "مدیر سیستم و توسعه‌دهنده کدآکادمی",
    createdAt: now,
  };

  const categories: CategoryItem[] = [
    {
      id: "cat_frontend",
      name: "توسعه فرانت‌اند",
      slug: "frontend",
      icon: "Layout",
      description: "React، Next.js، TypeScript و طراحی رابط کاربری مدرن",
    },
    {
      id: "cat_backend",
      name: "توسعه بک‌اند",
      slug: "backend",
      icon: "Server",
      description: "Node.js، NestJS، Go، Python Django و معماری میکروسرویس",
    },
    {
      id: "cat_ai",
      name: "هوش مصنوعی و دیتا",
      slug: "ai-data",
      icon: "BrainCircuit",
      description: "یادگیری ماشین، دیپ لرنینگ، LLM، پایتون و مهندسی داده",
    },
    {
      id: "cat_sec",
      name: "امنیت شبکه و هک قانونمند",
      slug: "cybersecurity",
      icon: "ShieldCheck",
      description: "تست نفوذ وب، امنیت شبکه، DevSecOps و تحلیل بدافزار",
    },
    {
      id: "cat_mobile",
      name: "برنامه‌نویسی موبایل",
      slug: "mobile",
      icon: "Smartphone",
      description: "Flutter، React Native، Kotlin و اپلیکیشن‌های کراس‌پلتفرم",
    },
    {
      id: "cat_devops",
      name: "دوآپس و کلود",
      slug: "devops",
      icon: "CloudCog",
      description: "Docker، Kubernetes، CI/CD، Linux و زیرساخت ابری",
    },
    {
      id: "cat_uiux_figma",
      name: "طراحی رابط کاربری و فیگما (UI/UX & Figma)",
      slug: "ui-ux-figma",
      icon: "Palette",
      description:
        "طراحی سیستم‌های دیزاین مدرن، پروتوتایپ تعاملی و تجربه کاربری حرفه‌ای با Figma",
    },
    {
      id: "cat_wordpress",
      name: "طراحی سایت با وردپرس (WordPress & Elementor)",
      slug: "wordpress",
      icon: "Globe",
      description:
        "ساخت فروشگاه‌های ووکامرس، قالب‌های اختصاصی، المنتور پرو و بهینه‌سازی سرعت و سئو",
    },
  ];

  const courses: DbCourse[] = [
    {
      id: "crs_nextjs_15",
      title: "بوت‌کمپ جامع Next.js 15، React 19 و معماری فول‌استک سازمانی",
      slug: "nextjs-15-fullstack-bootcamp",
      shortDesc:
        "آموزش پروژه‌محور ساخت اپلیکیشن‌های مقیاس‌پذیر با Next.js 15 App Router، Server Actions، Prisma و TypeScript.",
      description:
        "در این دوره فوق‌پیشرفته و کاملا پروژه‌محور، از مفاهیم پایه React 19 و رندرینگ سمت سرور (SSR/ISR) شروع کرده و تا پیاده‌سازی کامل یک پلتفرم فروشگاهی و SaaS با Next.js 15 پیش می‌رویم. تمامی مباحث امنیتی، احراز هویت، کشینگ پیشرفته و استقرار روی Docker پوشش داده شده است.",
      thumbnail: "/src/assets/images/course_nextjs_fullstack_1794952831549.jpg",
      previewVideoUrl: "",
      price: 4800000,
      discountPrice: 3450000,
      level: "ALL_LEVELS",
      duration: "۶۴ ساعت",
      prerequisites: "آشنایی با جاوااسکریپت و مبانی ری‌اکت",
      language: "فارسی",
      instructorName: "دکتر کیوان نادری",
      instructorTitle: "معمار ارشد فرانت‌اند",
      instructorBio:
        "بیش از ۱۱ سال تجربه تخصصی در مهندسی فرانت‌اند، مدرس بیش از ۲۰ هزار دانشجو در سراسر کشور.",
      isPublished: true,
      isFeatured: true,
      studentsCount: 1420,
      rating: 4.9,
      categoryId: "cat_frontend",
      createdAt: "2026-10-20T09:00:00.000Z",
      updatedAt: now,
      chapters: [
        {
          id: "ch_nx_1",
          title: "فصل اول: معماری مدرن وب و هسته Next.js 15",
          position: 1,
          lessons: [
            {
              id: "ls_nx_1",
              title: "معرفی دوره، مسیر یادگیری و بررسی پروژه نهایی",
              duration: "۱۸:۲۰",
              videoUrl: "",
              isFree: true,
              position: 1,
              summary:
                "آشنایی با ساختار App Router، استراتژی‌های رندرینگ و معماری فول‌استک در پروژه‌های واقعی.",
              codeSnippet: `export default async function CourseOverviewPage() {
  const courses = await getPublishedCourses();
  return <CatalogGrid items={courses} />;
}`,
            },
            {
              id: "ls_nx_2",
              title: "تفاوت عمیق Server Components و Client Components",
              duration: "۳۲:۱۰",
              videoUrl: "",
              isFree: true,
              position: 2,
              summary:
                "کاهش حجم باندل جاوااسکریپت با تفکیک مرزهای کلاینت و سرور و جریان استریمینگ Suspense.",
              codeSnippet: `"use client";
import { useOptimistic } from "react";

export function EnrollButton({ initialCount }: { initialCount: number }) {
  const [count, addOptimistic] = useOptimistic(initialCount, (s) => s + 1);
  return <button onClick={() => addOptimistic(1)}>{count} دانشجو</button>;
}`,
            },
            {
              id: "ls_nx_3",
              title: "معماری فولدرها، Dynamic Routes و Parallel Routes",
              duration: "۴۵:۰۰",
              videoUrl: "",
              isFree: false,
              position: 3,
              summary:
                "پیاده‌سازی روتینگ پیشرفته، Intercepting Routes برای مودال‌ها و مدیریت خطای لایه‌ای.",
              codeSnippet: `export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return { title: \`دوره \${slug} | کدآکادمی\` };
}`,
            },
          ],
        },
        {
          id: "ch_nx_2",
          title: "فصل دوم: کار با پایگاه داده، Prisma ORM و Server Actions",
          position: 2,
          lessons: [
            {
              id: "ls_nx_4",
              title: "طراحی اسکیماهای رابطه‌ای پیچیده با Prisma و PostgreSQL",
              duration: "۳۸:۱۵",
              videoUrl: "",
              isFree: false,
              position: 1,
              summary:
                "مدل‌سازی روابط یک‌به‌چند و چندبه‌چند بین دوره‌ها، فصل‌ها، سفارش‌ها و دسترسی‌های کاربران.",
              codeSnippet: `model Enrollment {
  id        String   @id @default(cuid())
  userId    String
  courseId  String
  @@unique([userId, courseId])
}`,
            },
            {
              id: "ls_nx_5",
              title: "پیاده‌سازی Mutations امن با Server Actions و اعتبارسنجی",
              duration: "۵۰:۴۰",
              videoUrl: "",
              isFree: false,
              position: 2,
              summary:
                "اعتبارسنجی ورودی‌ها در سمت سرور، کنترل دسترسی RBAC و بازسازی هوشمند کش.",
              codeSnippet: `export async function createOrder(courseIds: string[]) {
  const session = await requireSession();
  return prisma.$transaction(async (tx) => {
    return tx.order.create({ data: { userId: session.id, status: "PENDING" } });
  });
}`,
            },
          ],
        },
        {
          id: "ch_nx_3",
          title: "فصل سوم: احراز هویت، درگاه پرداخت و دیپلوی پروداکشن",
          position: 3,
          lessons: [
            {
              id: "ls_nx_6",
              title: "پیاده‌سازی RBAC و اتصال به درگاه پرداخت",
              duration: "۵۵:۲۰",
              videoUrl: "",
              isFree: false,
              position: 1,
              summary:
                "مدیریت نشست امن، وریفای تراکنش‌های بانکی و فعال‌سازی آنی دوره‌ها پس از پرداخت موفق.",
              codeSnippet: `if (paymentVerified) {
  await grantEnrollments(order.userId, order.items);
}`,
            },
          ],
        },
      ],
    },
    {
      id: "crs_ai_llm",
      title: "متخصص هوش مصنوعی، پایتون، LLM و مهندسی ایجنت‌های هوشمند",
      slug: "python-ai-llm-engineering",
      shortDesc:
        "از مبانی پایتون و یادگیری ماشین تا ساخت سیستم‌های RAG، فاین‌تیون مدل‌های زبانی و ایجنت‌های خودکار.",
      description:
        "این بوت‌کمپ جامع شما را از سطح مقدماتی پایتون به یک مهندس هوش مصنوعی آماده ورود به بازار کار تبدیل می‌کند. کار با PyTorch، LangChain، پایگاه‌داده‌های برداری (Vector DB) و پیاده‌سازی دستیارهای هوشمند فارسی را به صورت عملی یاد می‌گیرید.",
      thumbnail: "/src/assets/images/course_ai_llm_1794952832798.jpg",
      previewVideoUrl: "",
      price: 5900000,
      discountPrice: 4200000,
      level: "ALL_LEVELS",
      duration: "۷۸ ساعت",
      prerequisites: "بدون پیش‌نیاز (شروع از صفر پایتون)",
      language: "فارسی",
      instructorName: "دکتر امیرحسین فرهادی",
      instructorTitle: "پژوهشگر ارشد هوش مصنوعی و NLP",
      instructorBio:
        "دکترای هوش مصنوعی و مشاور تیم‌های داده‌کاوی و پیاده‌سازی مدل‌های زبانی سازمانی.",
      isPublished: true,
      isFeatured: true,
      studentsCount: 1890,
      rating: 5.0,
      categoryId: "cat_ai",
      createdAt: "2026-10-18T09:00:00.000Z",
      updatedAt: now,
      chapters: [
        {
          id: "ch_ai_1",
          title: "فصل اول: پایتون پیشرفته برای علوم داده و هوش مصنوعی",
          position: 1,
          lessons: [
            {
              id: "ls_ai_1",
              title: "مسیر یادگیری مهندسی AI و آماده‌سازی محیط Jupyter و CUDA",
              duration: "۲۲:۰۰",
              videoUrl: "",
              isFree: true,
              position: 1,
              summary:
                "نصب ابزارهای علمی پایتون، مدیریت محیط‌های مجازی و پیکربندی شتاب‌دهنده گرافیکی.",
              codeSnippet: `import torch
print("GPU Available:", torch.cuda.is_available())`,
            },
            {
              id: "ls_ai_2",
              title: "پردازش ماتریسی سریع با NumPy و تحلیل داده با Pandas",
              duration: "۴۹:۳۰",
              videoUrl: "",
              isFree: true,
              position: 2,
              summary:
                "جبر خطی برداری، پاک‌سازی دیتاست‌های متنی فارسی و آماده‌سازی فیچرها.",
              codeSnippet: `import numpy as np
embeddings = np.random.randn(1024, 768)
norms = np.linalg.norm(embeddings, axis=1, keepdims=True)`,
            },
          ],
        },
        {
          id: "ch_ai_2",
          title: "فصل دوم: شبکه‌های عصبی عمیق و معماری Transformer",
          position: 2,
          lessons: [
            {
              id: "ls_ai_3",
              title: "کالبدشکافی مکانیزم Attention و مدل‌های زبانی بزرگ (LLM)",
              duration: "۶۴:۱۰",
              videoUrl: "",
              isFree: false,
              position: 1,
              summary:
                "درک عمیق Self-Attention، توکنایزرها و نحوه استنتاج مدل‌های زبانی.",
              codeSnippet: `scores = torch.matmul(Q, K.transpose(-2, -1)) / math.sqrt(d_k)
attn = torch.softmax(scores, dim=-1)`,
            },
          ],
        },
        {
          id: "ch_ai_3",
          title: "فصل سوم: مهندسی RAG، LangChain و ایجنت‌های سازمانی",
          position: 3,
          lessons: [
            {
              id: "ls_ai_4",
              title: "ساخت سیستم پرسش و پاسخ روی اسناد فارسی با Vector DB",
              duration: "۵۲:۴۵",
              videoUrl: "",
              isFree: false,
              position: 1,
              summary:
                "چانکینگ هوشمند متون فارسی، جستجوی معنایی هیبرید و ارزیابی پاسخ مدل.",
              codeSnippet: `retriever = vector_store.as_retriever(search_kwargs={"k": 4})
docs = retriever.invoke("سیاست مرجوعی سفارشات")`,
            },
          ],
        },
      ],
    },
    {
      id: "crs_nestjs_backend",
      title: "معماری میکروسرویس و بک‌اند مقیاس‌پذیر با Node.js، NestJS و RabbitMQ",
      slug: "nestjs-microservices-architecture",
      shortDesc:
        "طراحی سیستم‌های توزیع‌شده، Event-Driven Architecture، Redis، کلین آرکیتکچر و تست‌نویسی حرفه‌ای.",
      description:
        "اگر می‌خواهید از یک برنامه‌نویس معمولی بک‌اند به یک Senior Backend Engineer تبدیل شوید، این دوره دقیقا برای شما طراحی شده است. پیاده‌سازی سیستم بانکی و سفارش‌گیری با قابلیت تحمل میلیون‌ها درخواست.",
      thumbnail: "/src/assets/images/course_nestjs_backend_1794952832658.jpg",
      previewVideoUrl: "",
      price: 4200000,
      discountPrice: 2990000,
      level: "ADVANCED",
      duration: "۵۲ ساعت",
      prerequisites: "آشنایی با جاوااسکریپت/تایپ‌اسکریپت و مفاهیم پایه بک‌اند",
      language: "فارسی",
      instructorName: "مهندس پویا رستمی",
      instructorTitle: "لید فنی بک‌اند",
      instructorBio:
        "توسعه‌دهنده سیستم‌های پرترافیک فین‌تک و مدرس معماری نرم‌افزار.",
      isPublished: true,
      isFeatured: true,
      studentsCount: 940,
      rating: 4.8,
      categoryId: "cat_backend",
      createdAt: "2026-10-15T09:00:00.000Z",
      updatedAt: now,
      chapters: [
        {
          id: "ch_ns_1",
          title: "فصل اول: معماری تمیز (DDD & Clean Architecture) در NestJS",
          position: 1,
          lessons: [
            {
              id: "ls_ns_1",
              title: "چرا مونولیت‌ها شکست می‌خورند؟ ورود به دنیای میکروسرویس",
              duration: "۲۵:۱۰",
              videoUrl: "",
              isFree: true,
              position: 1,
              summary:
                "مقایسه Bounded Contexts، الگوهای ارتباط سنکرون و آسنکرون و مدیریت خطا در سیستم‌های توزیع‌شده.",
              codeSnippet: `@EventPattern("order.completed")
async handleOrderCompleted(@Payload() event: OrderCompletedEvent) {
  await this.enrollmentService.activateCourse(event);
}`,
            },
            {
              id: "ls_ns_2",
              title: "پیاده‌سازی Dependency Injection و لایه‌بندی Domain",
              duration: "۴۴:۲۰",
              videoUrl: "",
              isFree: false,
              position: 2,
              summary:
                "جداسازی منطق دامنه از زیرساخت دیتابیس با الگوهای Repository و Unit of Work.",
              codeSnippet: `export interface OrderRepository {
  save(order: OrderAggregate): Promise<void>;
}`,
            },
          ],
        },
      ],
    },
    {
      id: "crs_cybersecurity",
      title: "متخصص تست نفوذ وب و باگ بانتی (OSWE & Bug Bounty Hunter)",
      slug: "web-penetration-testing-bug-bounty",
      shortDesc:
        "کشف آسیب‌پذیری‌های بحرانی وب، OWASP Top 10 پیشرفته، دور زدن WAF و کسب درآمد دلاری از باگ بانتی.",
      description:
        "آموزش صددرصد عملی هک قانونمند و امنیت وب‌اپلیکیشن‌ها روی آزمایشگاه‌های واقعی. از SQL Injection و XSS پیشرفته تا SSRF، Deserialization و تحلیل کد منبع.",
      thumbnail: "/src/assets/images/course_cybersecurity_1794952833875.jpg",
      previewVideoUrl: "",
      price: 5100000,
      discountPrice: 3800000,
      level: "INTERMEDIATE",
      duration: "۶۰ ساعت",
      prerequisites: "آشنایی مقدماتی با شبکه و پروتکل HTTP",
      language: "فارسی",
      instructorName: "مهندس سهراب کاظمی",
      instructorTitle: "محقق ارشد امنیت سایبری",
      instructorBio:
        "شکارچی باگ در پلتفرم‌های بین‌المللی با بیش از ۲۰۰ گزارش معتبر امنیتی.",
      isPublished: true,
      isFeatured: true,
      studentsCount: 1150,
      rating: 4.9,
      categoryId: "cat_sec",
      createdAt: "2026-10-12T09:00:00.000Z",
      updatedAt: now,
      chapters: [
        {
          id: "ch_sec_1",
          title: "فصل اول: متدولوژی Recon و شناسایی سطح حمله",
          position: 1,
          lessons: [
            {
              id: "ls_sec_1",
              title: "معرفی لابراتوار دوره و ابزارهای Burp Suite Pro",
              duration: "۲۹:۰۰",
              videoUrl: "",
              isFree: true,
              position: 1,
              summary:
                "پیکربندی پروکسی رهگیری ترافیک، تحلیل هدرهای امنیتی و شناخت نقاط ورودی API.",
              codeSnippet: `curl -I https://target.example/api/v1/health -H "X-Forwarded-For: 127.0.0.1"`,
            },
            {
              id: "ls_sec_2",
              title: "اتوماسیون فرآیند Subdomain Enumeration و اسکن سرویس‌ها",
              duration: "۴۷:۱۵",
              videoUrl: "",
              isFree: false,
              position: 2,
              summary:
                "شناسایی زیرساخت‌های پنهان، بررسی فایل‌های JS و کشف Endpointهای فراموش‌شده.",
              codeSnippet: `subfinder -d example.com -silent | httpx -status-code -title`,
            },
          ],
        },
      ],
    },
    {
      id: "crs_devops_k8s",
      title: "آموزش جامع Docker، Kubernetes و مهندسی DevOps در پروداکشن",
      slug: "devops-docker-kubernetes-masterclass",
      shortDesc:
        "کانتینرسازی، ارکستریشن کلاسترهای کوبرنتیز، GitLab CI/CD، مانیتورینگ Prometheus و Grafana.",
      description:
        "صفر تا صد زیرساخت مدرن ابری و اتوماسیون استقرار نرم‌افزار. یاد بگیرید چگونه سرویس‌های بدون قطعی (Zero-Downtime) را روی سرورهای لینوکسی و کلود مدیریت کنید.",
      thumbnail: "/src/assets/images/course_devops_k8s_1794952834411.jpg",
      previewVideoUrl: "",
      price: 3900000,
      discountPrice: 2850000,
      level: "INTERMEDIATE",
      duration: "۴۶ ساعت",
      prerequisites: "آشنایی با دستورات پایه لینوکس",
      language: "فارسی",
      instructorName: "مهندس نیما شریفی",
      instructorTitle: "مهندس ارشد SRE و زیرساخت ابری",
      instructorBio:
        "مدیر زیرساخت ابری با تجربه مدیریت کلاسترهای بیش از ۲۰۰ نود.",
      isPublished: true,
      isFeatured: true,
      studentsCount: 780,
      rating: 4.8,
      categoryId: "cat_devops",
      createdAt: "2026-10-10T09:00:00.000Z",
      updatedAt: now,
      chapters: [
        {
          id: "ch_dev_1",
          title: "فصل اول: تسلط کامل بر Docker و بهینه‌سازی ایمیج‌ها",
          position: 1,
          lessons: [
            {
              id: "ls_dev_1",
              title: "معماری هسته لینوکس، Namespaces و Cgroups",
              duration: "۲۰:۳۰",
              videoUrl: "",
              isFree: true,
              position: 1,
              summary:
                "درک سازوکار ایزوله‌سازی کانتینرها در هسته لینوکس و تفاوت آن با ماشین‌های مجازی.",
              codeSnippet: `FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev`,
            },
            {
              id: "ls_dev_2",
              title: "نوشتن Multi-stage Dockerfile استاندارد برای پروداکشن",
              duration: "۳۶:۰۰",
              videoUrl: "",
              isFree: false,
              position: 2,
              summary:
                "کاهش حجم ایمیج تا ۹۰٪، اجرای غیرروت و بررسی امنیت لایه‌ها.",
              codeSnippet: `docker buildx build --platform linux/amd64 -t academy-api:1.0 .`,
            },
          ],
        },
      ],
    },
    {
      id: "crs_algorithms_free",
      title: "مبانی الگوریتم، ساختمان داده و آمادگی مصاحبه شرکت‌های بزرگ",
      slug: "algorithms-data-structures-free",
      shortDesc:
        "دوره رایگان تقویت تفکر الگوریتمی، پیچیدگی زمانی Big-O، درخت‌ها، گراف‌ها و برنامه‌نویسی پویا.",
      description:
        "پایه و اساس هر برنامه‌نویس حرفه‌ای، درک عمیق ساختمان داده و الگوریتم است. این دوره به صورت کاملا رایگان برای ارتقای سطح علمی جامعه برنامه‌نویسان ایران منتشر شده است.",
      thumbnail: "/src/assets/images/course_algorithms_1794952833151.jpg",
      previewVideoUrl: "",
      price: 0,
      discountPrice: 0,
      level: "BEGINNER",
      duration: "۲۴ ساعت",
      prerequisites: "آشنایی اولیه با یک زبان برنامه‌نویسی",
      language: "فارسی",
      instructorName: "دکتر کیوان نادری",
      instructorTitle: "معمار ارشد نرم‌افزار",
      instructorBio: "مدرس دوره‌های مهندسی نرم‌افزار و الگوریتم.",
      isPublished: true,
      isFeatured: true,
      studentsCount: 3410,
      rating: 5.0,
      categoryId: "cat_backend",
      createdAt: "2026-10-08T09:00:00.000Z",
      updatedAt: now,
      chapters: [
        {
          id: "ch_alg_1",
          title: "فصل اول: تحلیل پیچیدگی زمانی و فضایی (Big-O)",
          position: 1,
          lessons: [
            {
              id: "ls_alg_1",
              title: "تحلیل کارایی الگوریتم‌ها و مقایسه ساختارهای حافظه",
              duration: "۳۱:۰۰",
              videoUrl: "",
              isFree: true,
              position: 1,
              summary:
                "محاسبه مرتبه زمانی O(1)، O(log n)، O(n) و بهینه‌سازی حلقه‌های تودرتو.",
              codeSnippet: `function binarySearch(arr: number[], target: number): number {
  let left = 0, right = arr.length - 1;
  while (left <= right) {
    const mid = Math.floor((left + right) / 2);
    if (arr[mid] === target) return mid;
    if (arr[mid] < target) left = mid + 1;
    else right = mid - 1;
  }
  return -1;
}`,
            },
            {
              id: "ls_alg_2",
              title: "آرایه‌ها، لیست‌های پیوندی و تکنیک Two Pointers",
              duration: "۴۲:۱۰",
              videoUrl: "",
              isFree: true,
              position: 2,
              summary:
                "حل مسائل کلاسیک مصاحبه‌های فنی با الگوی دو اشاره‌گر و پنجره لغزان.",
              codeSnippet: `function twoSumSorted(nums: number[], target: number) {
  let l = 0, r = nums.length - 1;
  while (l < r) {
    const sum = nums[l] + nums[r];
    if (sum === target) return [l, r];
    sum < target ? l++ : r--;
  }
  return null;
}`,
            },
          ],
        },
      ],
    },
  ];

  const discountCodes: DiscountCodeItem[] = [
    {
      id: "cpn_bahar30",
      code: "BAHAR30",
      type: "PERCENTAGE",
      value: 30,
      maxUses: 200,
      usedCount: 14,
      expiresAt: "2027-06-21T23:59:59.000Z",
      isActive: true,
      createdAt: now,
    },
    {
      id: "cpn_welcome500",
      code: "WELCOME500",
      type: "FIXED",
      value: 500000,
      maxUses: 100,
      usedCount: 8,
      expiresAt: "2027-06-21T23:59:59.000Z",
      isActive: true,
      createdAt: now,
    },
  ];

  const enrollments: DbEnrollment[] = [];

  const orders: DbOrder[] = [];

  const reviews: DbReview[] = [
    {
      id: "rev_seed_1",
      userId: "usr_guest_seed",
      userName: "سارا شریعتی",
      authorRole: "STUDENT",
      courseId: courses[0].id,
      rating: 5,
      comment:
        "بهترین و عمیق‌ترین دوره Next.js به زبان فارسی! بخش Server Actions و معماری Prisma واقعا دید من رو به فول‌استک عوض کرد.",
      status: "APPROVED",
      createdAt: now,
    },
    {
      id: "rev_seed_2",
      userId: adminUser.id,
      userName: adminUser.name,
      authorRole: "ADMIN",
      courseId: courses[1].id,
      rating: 5,
      comment:
        "نسخه جدید فصل ایجنت‌های هوشمند و فایل‌های پروژه همراه با سورس‌کد کامل به این دوره اضافه شد.",
      status: "APPROVED",
      createdAt: now,
    },
  ];

  const instructors: InstructorApplication[] = [];

  const news: NewsArticle[] = [
    {
      id: "news_seed_1",
      title: "انتشار نسخه جدید TypeScript و بهبود چشمگیر سرعت کامپایلر در پروژه‌های بزرگ",
      slug: "typescript-compiler-speed-upgrade",
      summary:
        "تیم مهندسی تایپ‌اسکریپت از بهینه‌سازی‌های حافظه و پردازش موازی برای کاهش زمان بیلد در مونوریپوهای سازمانی رونمایی کرد.",
      content:
        "در به‌روزرسانی جدید اکوسیستم TypeScript، تحلیل تایپ‌ها و بررسی پروژه‌های چندماژولی تا ۴۵ درصد سریع‌تر شده است. توسعه‌دهندگان React و Next.js می‌توانند بدون تغییر در پیکربندی اصلی، از خطاگیری آنی‌تر در ویرایشگر و زمان بیلد کوتاه‌تر در پایپ‌لاین‌های CI/CD بهره‌مند شوند.",
      category: "توسعه وب",
      imageUrl: "/src/assets/images/course_nextjs_fullstack_1794952831549.jpg",
      authorName: "تحریریه کدآکادمی",
      isPublished: true,
      createdAt: "2026-11-15T09:00:00.000Z",
    },
    {
      id: "news_seed_2",
      title: "معماری ایجنت‌های هوشمند چندابزاری: استاندارد جدید مهندسی LLM در سال ۲۰۲۶",
      slug: "multi-tool-ai-agents-2026",
      summary:
        "شرکت‌های فناوری از چت‌بات‌های ساده به سمت ایجنت‌های خودکار با قابلیت اجرای کد، ارزیابی امنیتی و اتصال مستقیم به پایگاه‌داده حرکت کرده‌اند.",
      content:
        "مهندسی هوش مصنوعی امروز تنها محدود به نوشتن پرامپت نیست؛ ترکیب سیستم‌های RAG هیبریدی، ابزارهای فراخوانی ساختاریافته (Structured Tool Calling) و لایه‌های کنترلی Guardrails باعث شده است ایجنت‌ها با دقت بالا در فرآیندهای واقعی تولید نرم‌افزار و پشتیبانی فنی به کار گرفته شوند.",
      category: "هوش مصنوعی",
      imageUrl: "/src/assets/images/course_ai_llm_1794952832798.jpg",
      authorName: "دکتر امیرحسین فرهادی",
      isPublished: true,
      createdAt: "2026-11-12T11:30:00.000Z",
    },
    {
      id: "news_seed_3",
      title: "راهنمای عملی طراحی دیزاین‌سیستم در Figma و انتقال بدون خطا به Tailwind v4",
      slug: "figma-design-system-to-tailwind-v4",
      summary:
        "چگونه متغیرهای رنگی و تایپوگرافی در فیگما را مستقیماً به توکن‌های CSS و کلاس‌های Tailwind تبدیل کنیم.",
      content:
        "هماهنگی میان طراحان UI/UX و توسعه‌دهندگان فرانت‌اند یکی از کلیدی‌ترین عوامل کیفیت محصول است. با استفاده از Variables در Figma و تعریف متغیرهای استاندارد در Tailwind CSS v4، تغییر تم‌های تاریک و روشن و نگه‌داری کامپوننت‌ها با سرعت چندبرابری انجام می‌شود.",
      category: "UI/UX و فیگما",
      imageUrl: "/src/assets/images/course_devops_k8s_1794952834411.jpg",
      authorName: "تحریریه کدآکادمی",
      isPublished: true,
      createdAt: "2026-11-08T14:00:00.000Z",
    },
    {
      id: "news_seed_4",
      title: "الگوهای عملی React 19 Actions و فرم‌های بدون تاخیر با Optimistic UI",
      slug: "react-19-server-actions-patterns",
      summary:
        "بررسی عمیق هوک‌های useActionState و useOptimistic برای ساخت فرم‌های فول‌استک سریع و بدون کدهای تکراری.",
      content:
        "در React 19 مدیریت تراکنش‌های ناهمزمان و ارسال فرم‌ها استاندارد شده است. ترکیب Server Actions با اعتبارسنجی ساختاریافته و وضعیت خوش‌بینانه باعث می‌شود حجم کدهای مدیریت State نصف شده و تجربه کاربری کاملاً آنی باقی بماند.",
      category: "توسعه وب",
      imageUrl: "/src/assets/images/course_nextjs_fullstack_1794952831549.jpg",
      authorName: "دکتر کیوان نادری",
      isPublished: true,
      createdAt: "2026-11-05T10:15:00.000Z",
    },
    {
      id: "news_seed_5",
      title: "چک‌لیست امنیت API در OWASP 2026: مقابله با آسیب‌پذیری BOLA در میکروسرویس‌ها",
      slug: "owasp-api-security-2026-checklist",
      summary:
        "چرا نقص کنترل دسترسی در سطح شیء همچنان خطرناک‌ترین آسیب‌پذیری API است و چگونه با RLS جلوی نشت داده را بگیریم.",
      content:
        "گزارش‌های امنیتی نشان می‌دهد خطاهای احراز دسترسی از آسیب‌پذیری‌های تزریق کد پیشی گرفته‌اند. اعمال سیاست‌های Row Level Security در لایه دیتابیس در کنار توکن‌های محدودشده، بخش بزرگی از تهدیدات را به‌صورت ساختاری حذف می‌کند.",
      category: "امنیت سایبری",
      imageUrl: "/src/assets/images/course_cybersecurity_1794952833679.jpg",
      authorName: "مهندس سهراب کاظمی",
      isPublished: true,
      createdAt: "2026-11-02T16:45:00.000Z",
    },
    {
      id: "news_seed_6",
      title: "مهاجرت از Ingress کلاسیک به Kubernetes Gateway API در کلاسترهای پرترافیک",
      slug: "kubernetes-gateway-api-migration",
      summary:
        "تقسیم ترافیک مبتنی بر نقش، انتشار Canary و مدیریت یکپارچه گواهی TLS با استاندارد جدید Gateway API.",
      content:
        "تیم‌های DevOps و مهندسی پلتفرم در حال جایگزینی انوتیشن‌های پراکنده Ingress با Gateway API هستند. با پشتیبانی بومی از توزیع وزن ترافیک، استقرارهای بدون قطعی (Zero-Downtime) با اطمینان بسیار بیشتری انجام می‌شوند.",
      category: "دواپس و کلود",
      imageUrl: "/src/assets/images/course_devops_k8s_1794952834411.jpg",
      authorName: "مهندس نیما شریفی",
      isPublished: true,
      createdAt: "2026-10-29T09:20:00.000Z",
    },
    {
      id: "news_seed_7",
      title: "جستجوی ترکیبی برداری و متنی در PostgreSQL با pgvector و الگوریتم RRF",
      slug: "postgresql-pgvector-hybrid-search",
      summary:
        "چگونه دقت سیستم‌های RAG سازمانی را بدون راه‌اندازی دیتابیس برداری جداگانه به حداکثر برسانیم.",
      content:
        "ترکیب ایندکس‌های HNSW در افزونه pgvector با جستجوی تمام‌متن بومی PostgreSQL از طریق Reciprocal Rank Fusion، دقت بازیابی اسناد فارسی و انگلیسی را به‌شکل چشمگیری افزایش می‌دهد.",
      category: "هوش مصنوعی",
      imageUrl: "/src/assets/images/course_ai_llm_1794952832798.jpg",
      authorName: "دکتر امیرحسین فرهادی",
      isPublished: true,
      createdAt: "2026-10-24T13:10:00.000Z",
    },
    {
      id: "news_seed_8",
      title: "اجرای بومی TypeScript در Node.js: بنچمارک‌ها، محدودیت‌ها و ابزارهای پروداکشن",
      slug: "nodejs-native-typescript-runtime",
      summary:
        "حذف خودکار تایپ‌ها در هسته Node.js چه تغییری در سرعت اسکریپت‌ها، تست‌های خودکار و سرویس‌های بک‌اند ایجاد می‌کند.",
      content:
        "پشتیبانی مستقیم Node.js از اجرای فایل‌های TypeScript پیچیدگی ابزارهای بیلد را برای میکروسرویس‌ها و تست‌های node:test به‌حداقل رسانده است و راه‌اندازی پروژه‌های تیمی را بسیار سریع‌تر می‌کند.",
      category: "بک‌اند",
      imageUrl: "/src/assets/images/course_nestjs_backend_1794952833158.jpg",
      authorName: "مهندس پویا رستمی",
      isPublished: true,
      createdAt: "2026-10-19T11:00:00.000Z",
    },
  ];

  return {
    users: [adminUser],
    categories,
    courses,
    enrollments,
    orders,
    reviews,
    discountCodes,
    instructors,
    news,
    contentSubmissions: [],
    settings: { ...DEFAULT_PLATFORM_SETTINGS },
  };
}

function migrateLegacyDemoUsers(db: DatabaseSchema): boolean {
  let changed = false;
  const legacyEmails = new Set(["admin@academy.ir", "student@academy.ir"]);

  const filtered = db.users.filter((u) => {
    const emailLower = u.email.toLowerCase();
    if (legacyEmails.has(emailLower)) {
      changed = true;
      return false;
    }
    if (u.role === "ADMIN" && emailLower !== ADMIN_EMAIL) {
      u.role = "STUDENT";
      changed = true;
    }
    return true;
  });

  if (!filtered.some((u) => u.email.toLowerCase() === ADMIN_EMAIL)) {
    filtered.unshift({
      id: "usr_admin_1",
      name: "مهرشاد روحی",
      email: ADMIN_EMAIL,
      passwordHash: ADMIN_PASSWORD_HASH,
      role: "ADMIN",
      phone: "09102554874",
      bio: "مدیر سیستم و توسعه‌دهنده کدآکادمی",
      createdAt: new Date().toISOString(),
    });
    changed = true;
  }

  if (changed) {
    db.users = filtered;
  }
  return changed;
}

function migrateSchemaExtensions(db: DatabaseSchema): boolean {
  let changed = false;
  const seed = buildSeedData();

  if (!Array.isArray(db.instructors)) {
    db.instructors = [];
    changed = true;
  }
  if (!Array.isArray(db.news)) {
    db.news = seed.news;
    changed = true;
  } else {
    for (const seedItem of seed.news) {
      if (!db.news.some((n) => n.id === seedItem.id || n.slug === seedItem.slug)) {
        db.news.push(seedItem);
        changed = true;
      }
    }
  }
  if (!Array.isArray(db.contentSubmissions)) {
    db.contentSubmissions = [];
    changed = true;
  }
  for (const crs of db.courses) {
    if (!crs.moderationStatus) {
      crs.moderationStatus = "approved";
      changed = true;
    }
  }

  // Ensure UI/UX & Figma and WordPress departments exist in existing local caches
  for (const requiredSlug of ["ui-ux-figma", "wordpress"]) {
    if (!db.categories.some((c) => c.slug === requiredSlug)) {
      const cat = seed.categories.find((c) => c.slug === requiredSlug);
      if (cat) {
        db.categories.push(cat);
        changed = true;
      }
    }
  }

  // Migrate legacy Hero defaults (removing BAHAR30 promo kicker above headline and updating main H1/subtitle)
  if (db.settings) {
    if (
      db.settings.heroKicker &&
      db.settings.heroKicker.includes("BAHAR30")
    ) {
      db.settings.heroKicker = DEFAULT_PLATFORM_SETTINGS.heroKicker;
      changed = true;
    }
    if (
      db.settings.heroTitle ===
      "مهندسی نرم‌افزار را در مقیاس شرکت‌های تراز اول تجربه کنید"
    ) {
      db.settings.heroTitle = DEFAULT_PLATFORM_SETTINGS.heroTitle;
      changed = true;
    }
    if (
      db.settings.heroSubtitle ===
      "آموزش عمیق و ۱۰۰٪ پروژه‌محور برنامه‌نویسی، هوش مصنوعی، معماری بک‌اند و امنیت شبکه به همراه منتورشیپ مستقیم و بازبینی کد."
    ) {
      db.settings.heroSubtitle = DEFAULT_PLATFORM_SETTINGS.heroSubtitle;
      changed = true;
    }
    if (
      db.settings.defaultPalette === "indigo_slate" ||
      db.settings.themePalette === "indigo_slate"
    ) {
      db.settings.defaultPalette = "galaxy_blue";
      db.settings.themePalette = "galaxy_blue";
      changed = true;
    }
  }

  return changed;
}

export function stripBase64Payloads<T>(value: T): T {
  const visit = (node: unknown, parentKey?: string): unknown => {
    if (typeof node === "string") {
      if (isBase64DataUrl(node)) {
        return parentKey === "thumbnail"
          ? "/src/assets/images/course_nextjs_fullstack_1794952831549.jpg"
          : "";
      }
      return node;
    }
    if (Array.isArray(node)) {
      return node.map((item) => visit(item, parentKey));
    }
    if (node && typeof node === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        out[k] = visit(v, k);
      }
      return out;
    }
    return node;
  };
  return visit(value) as T;
}

export function safeStorageSetItem(
  storage: StorageAdapter,
  key: string,
  value: string
): boolean {
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function readAuthoritativeStoredSettings(
  storage: StorageAdapter
): PlatformSettings | null {
  try {
    const raw = storage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlatformSettings>;
    if (parsed && typeof parsed === "object") {
      return mergePlatformSettings(parsed);
    }
  } catch {
    // Ignore corrupted settings cache
  }
  return null;
}

function readDeletedCourseIds(storage: StorageAdapter): Set<string> {
  try {
    const raw = storage.getItem(DELETED_COURSE_IDS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.map((id) => String(id)));
    }
  } catch {
    // Ignore corrupted tombstone cache
  }
  return new Set();
}

function recordDeletedCourseId(id: string, storage: StorageAdapter): void {
  try {
    const set = readDeletedCourseIds(storage);
    set.add(id);
    storage.setItem(DELETED_COURSE_IDS_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // Ignore storage quota failures
  }
}

export function readLocalDb(
  storage: StorageAdapter = getDefaultStorage()
): DatabaseSchema {
  const persistedSettings = readAuthoritativeStoredSettings(storage);
  const deletedCourseIds = readDeletedCourseIds(storage);
  try {
    const raw = storage.getItem(DB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      if (
        parsed &&
        Array.isArray(parsed.users) &&
        Array.isArray(parsed.categories) &&
        Array.isArray(parsed.courses) &&
        Array.isArray(parsed.enrollments) &&
        Array.isArray(parsed.orders) &&
        Array.isArray(parsed.reviews) &&
        Array.isArray(parsed.discountCodes)
      ) {
        const db = parsed as DatabaseSchema;
        let needsSave = migrateLegacyDemoUsers(db);
        if (migrateSchemaExtensions(db)) {
          needsSave = true;
        }
        if (deletedCourseIds.size > 0) {
          const beforeLen = db.courses.length;
          db.courses = db.courses.filter((c) => !deletedCourseIds.has(c.id));
          if (db.courses.length !== beforeLen) {
            db.enrollments = db.enrollments.filter(
              (e) => !deletedCourseIds.has(e.courseId)
            );
            db.reviews = db.reviews.filter(
              (r) => !deletedCourseIds.has(r.courseId)
            );
            db.contentSubmissions = db.contentSubmissions.filter(
              (s) => !deletedCourseIds.has(s.courseId)
            );
            needsSave = true;
          }
        }
        const normalizedSettings = persistedSettings
          ? persistedSettings
          : mergePlatformSettings(db.settings);
        if (!db.settings) {
          db.settings = normalizedSettings;
          needsSave = true;
        } else {
          db.settings = normalizedSettings;
        }
        if (needsSave) {
          writeLocalDb(db, storage);
        }
        return db;
      }
    }
  } catch {
    // Re-seed if localStorage contains corrupted JSON
  }
  const seed = buildSeedData();
  if (deletedCourseIds.size > 0) {
    seed.courses = seed.courses.filter((c) => !deletedCourseIds.has(c.id));
    seed.enrollments = seed.enrollments.filter(
      (e) => !deletedCourseIds.has(e.courseId)
    );
    seed.reviews = seed.reviews.filter(
      (r) => !deletedCourseIds.has(r.courseId)
    );
  }
  if (persistedSettings) {
    seed.settings = persistedSettings;
  }
  writeLocalDb(seed, storage);
  return seed;
}

export function writeLocalDb(
  data: DatabaseSchema,
  storage: StorageAdapter = getDefaultStorage(),
  options?: { syncSettings?: boolean }
): void {
  const sanitized = stripBase64Payloads(data);
  const deletedCourseIds = readDeletedCourseIds(storage);
  if (deletedCourseIds.size > 0) {
    sanitized.courses = sanitized.courses.filter(
      (c) => !deletedCourseIds.has(c.id)
    );
  }
  if (options?.syncSettings) {
    const normalized = mergePlatformSettings(sanitized.settings);
    sanitized.settings = normalized;
    safeStorageSetItem(storage, SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
  } else {
    const authoritative = readAuthoritativeStoredSettings(storage);
    if (authoritative) {
      sanitized.settings = authoritative;
    }
  }
  safeStorageSetItem(storage, DB_STORAGE_KEY, JSON.stringify(sanitized));
}

function serializeCourseSummary(
  course: DbCourse,
  db: DatabaseSchema
): CourseSummary {
  const cat = db.categories.find((c) => c.id === course.categoryId);
  const ratingStats = computeCourseRatingStats(db.reviews, course.id);
  const normalizedStatus = normalizeModerationStatus(
    course.moderationStatus,
    "approved"
  );
  return {
    id: course.id,
    title: course.title,
    slug: course.slug,
    shortDesc: course.shortDesc,
    thumbnail: course.thumbnail,
    price: course.price,
    discountPrice: course.discountPrice,
    fullAccess: Boolean(course.fullAccess),
    instructorSharePercent:
      typeof course.instructorSharePercent === "number"
        ? course.instructorSharePercent
        : 70,
    instructorDiscountPercent:
      typeof course.instructorDiscountPercent === "number"
        ? course.instructorDiscountPercent
        : 0,
    instructorId: course.instructorId ?? null,
    instructorEmail: course.instructorEmail ?? null,
    level: course.level,
    duration: course.duration,
    instructorName: course.instructorName,
    instructorTitle: course.instructorTitle,
    studentsCount: course.studentsCount,
    rating: ratingStats.averageRating ?? 0,
    reviewCount: ratingStats.reviewCount,
    isPublished: course.isPublished,
    isFeatured: course.isFeatured,
    moderationStatus: normalizedStatus,
    approvalStatus: normalizedStatus,
    rejectionReason: course.rejectionReason ?? null,
    categoryId: course.categoryId,
    category: cat
      ? { id: cat.id, name: cat.name, slug: cat.slug }
      : { id: course.categoryId, name: "برنامه‌نویسی", slug: "general" },
    createdAt: course.createdAt,
  };
}

function toSupabaseCourseRow(course: DbCourse): SupabaseCourseRow {
  const normalizedStatus = normalizeModerationStatus(
    course.moderationStatus,
    "approved"
  );
  return {
    id: course.id,
    title: course.title,
    slug: course.slug,
    short_desc: course.shortDesc,
    description: course.description,
    thumbnail: course.thumbnail,
    preview_video_url: course.previewVideoUrl,
    price: course.price,
    discount_price: course.discountPrice,
    full_access: Boolean(course.fullAccess),
    instructor_share_percent:
      typeof course.instructorSharePercent === "number"
        ? course.instructorSharePercent
        : 70,
    instructor_discount_percent:
      typeof course.instructorDiscountPercent === "number"
        ? course.instructorDiscountPercent
        : 0,
    instructor_id: course.instructorId ?? null,
    instructor_email: course.instructorEmail ?? null,
    instructor_name: course.instructorName,
    instructor_title: course.instructorTitle,
    instructor_bio: course.instructorBio,
    level: course.level,
    duration: course.duration,
    prerequisites: course.prerequisites,
    language: course.language,
    students_count: course.studentsCount,
    rating: course.rating,
    is_published: Boolean(course.isPublished),
    is_featured: Boolean(course.isFeatured),
    status: normalizedStatus,
    approval_status: normalizedStatus,
    rejection_reason: course.rejectionReason ?? null,
    category_id: course.categoryId,
    chapters: course.chapters,
    created_at: course.createdAt,
    updated_at: course.updatedAt,
  };
}

function fromSupabaseCourseRow(row: SupabaseCourseRow): DbCourse {
  const levelStr = String(row.level || "ALL_LEVELS");
  const validLevel: CourseLevel =
    levelStr === "BEGINNER" ||
    levelStr === "INTERMEDIATE" ||
    levelStr === "ADVANCED" ||
    levelStr === "ALL_LEVELS"
      ? levelStr
      : "ALL_LEVELS";
  return {
    id: String(row.id),
    title: String(row.title || "دوره آموزشی"),
    slug: String(row.slug || row.id),
    shortDesc: String(row.short_desc || ""),
    description: String(row.description || ""),
    thumbnail:
      String(row.thumbnail || "") ||
      "/src/assets/images/course_nextjs_fullstack_1794952831549.jpg",
    previewVideoUrl: String(row.preview_video_url || ""),
    price: Number(row.price) || 0,
    discountPrice:
      row.discount_price !== null && row.discount_price !== undefined
        ? Number(row.discount_price)
        : null,
    fullAccess: Boolean(row.full_access),
    instructorSharePercent:
      typeof row.instructor_share_percent === "number"
        ? row.instructor_share_percent
        : 70,
    instructorDiscountPercent:
      typeof row.instructor_discount_percent === "number"
        ? row.instructor_discount_percent
        : 0,
    instructorId: row.instructor_id ?? null,
    instructorEmail: row.instructor_email ?? null,
    instructorName: String(row.instructor_name || "مدرس کدآکادمی"),
    instructorTitle: String(row.instructor_title || "مهندس نرم‌افزار"),
    instructorBio: String(row.instructor_bio || ""),
    level: validLevel,
    duration: String(row.duration || "۲۰ ساعت"),
    prerequisites: String(row.prerequisites || ""),
    language: String(row.language || "فارسی"),
    studentsCount: Number(row.students_count) || 0,
    rating: Number(row.rating) || 5.0,
    isPublished: Boolean(row.is_published),
    isFeatured: Boolean(row.is_featured),
    moderationStatus: normalizeModerationStatus(
      row.approval_status ?? row.status,
      "approved"
    ),
    rejectionReason: row.rejection_reason ?? null,
    categoryId: String(row.category_id || "cat_frontend"),
    chapters: Array.isArray(row.chapters) ? (row.chapters as DbChapter[]) : [],
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

async function hydrateCatalogFromSupabase(
  db: DatabaseSchema,
  storage: StorageAdapter
): Promise<void> {
  const [coursesRes, catsRes, couponsRes, settingsRes, subsRes, reviewsRes] =
    await Promise.all([
      fetchAllSupabaseCourses(),
      fetchAllSupabaseCategories(),
      fetchAllSupabaseDiscountCodes(),
      fetchSupabaseSiteSettings(),
      fetchAllSupabaseSubmissions(),
      fetchAllSupabaseCourseReviews(),
    ]);

  let changed = false;

  if (catsRes.ok && catsRes.data.length > 0) {
    for (const remoteCat of catsRes.data) {
      const idx = db.categories.findIndex((c) => c.id === remoteCat.id);
      if (idx !== -1) {
        db.categories[idx] = remoteCat;
      } else {
        db.categories.push(remoteCat);
      }
    }
    changed = true;
  }

  const deletedCourseIds = readDeletedCourseIds(storage);
  if (coursesRes.ok && coursesRes.data.length > 0) {
    for (const row of coursesRes.data) {
      const mapped = fromSupabaseCourseRow(row);
      if (deletedCourseIds.has(mapped.id)) continue;
      const idx = db.courses.findIndex((c) => c.id === mapped.id);
      if (idx !== -1) {
        db.courses[idx] = mapped;
      } else {
        db.courses.unshift(mapped);
      }
    }
    changed = true;
  }

  if (couponsRes.ok && couponsRes.data.length > 0) {
    for (const remoteCoupon of couponsRes.data) {
      const idx = db.discountCodes.findIndex((d) => d.id === remoteCoupon.id);
      if (idx !== -1) {
        db.discountCodes[idx] = remoteCoupon;
      } else {
        db.discountCodes.unshift(remoteCoupon);
      }
    }
    changed = true;
  }

  let settingsUpdated = false;
  if (settingsRes.ok && settingsRes.data) {
    db.settings = mergePlatformSettings({
      ...db.settings,
      ...settingsRes.data,
    });
    changed = true;
    settingsUpdated = true;
  }

  if (subsRes.ok && subsRes.data.length > 0) {
    for (const remoteSub of subsRes.data) {
      const idx = db.contentSubmissions.findIndex((s) => s.id === remoteSub.id);
      if (idx !== -1) {
        db.contentSubmissions[idx] = remoteSub;
      } else {
        db.contentSubmissions.unshift(remoteSub);
      }
    }
    changed = true;
  }

  if (reviewsRes.ok && reviewsRes.data.length > 0) {
    for (const remoteRev of reviewsRes.data) {
      const idx = db.reviews.findIndex((r) => r.id === remoteRev.id);
      if (idx !== -1) {
        db.reviews[idx] = {
          ...db.reviews[idx],
          ...remoteRev,
        };
      } else {
        db.reviews.unshift(remoteRev);
      }
    }
    changed = true;
  }

  if (changed) {
    writeLocalDb(db, storage, { syncSettings: settingsUpdated });
  }
}

export class LocalApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

interface CachedSessionUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  enrolledCourseIds: string[];
  createdAt: string;
}

function readCachedSessionUser(storage: StorageAdapter): CachedSessionUser | null {
  try {
    const raw = storage.getItem(SESSION_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedSessionUser>;
    if (!parsed || !parsed.id || !parsed.email) return null;
    return {
      id: String(parsed.id),
      name: String(parsed.name || "کاربر"),
      email: String(parsed.email).toLowerCase().trim(),
      role: normalizeRole(parsed.role),
      enrolledCourseIds: normalizeEnrolledCourses(parsed.enrolledCourseIds),
      createdAt: parsed.createdAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function writeCachedSessionUser(
  storage: StorageAdapter,
  user: PublicUser,
  enrolledCourseIds: string[]
): void {
  const payload: CachedSessionUser = {
    id: user.id,
    name: user.name,
    email: user.email.toLowerCase().trim(),
    role: user.role,
    enrolledCourseIds: normalizeEnrolledCourses(enrolledCourseIds),
    createdAt: user.createdAt,
  };
  safeStorageSetItem(storage, SESSION_USER_KEY, JSON.stringify(payload));
}

export function syncSupabaseAuthSessionToLocalStore(
  user: PublicUser | null,
  externalEnrolledCourseIds: string[] = [],
  storage: StorageAdapter = getDefaultStorage()
): string[] {
  if (!user) {
    storage.removeItem(AUTH_TOKEN_KEY);
    storage.removeItem(SESSION_USER_KEY);
    return [];
  }

  const db = readLocalDb(storage);
  const normalizedEmail = user.email.toLowerCase().trim();
  const existingIdx = db.users.findIndex(
    (u) => u.id === user.id || u.email.toLowerCase() === normalizedEmail
  );

  const previousId = existingIdx !== -1 ? db.users[existingIdx].id : null;
  const existingUser = existingIdx !== -1 ? db.users[existingIdx] : null;

  const preservedBanned = Boolean(user.isBanned || existingUser?.isBanned);
  const preservedActive = preservedBanned
    ? false
    : existingUser
      ? Boolean(existingUser.isActive && (user.isActive ?? true))
      : (user.isActive ?? true);

  const syncedDbUser: DbUser = {
    id: user.id,
    name: user.name,
    email: normalizedEmail,
    username: user.username ?? existingUser?.username ?? null,
    passwordHash: existingUser?.passwordHash ?? "",
    role:
      normalizedEmail === ADMIN_EMAIL
        ? "ADMIN"
        : user.role !== "STUDENT"
        ? user.role
        : existingUser?.role ?? "STUDENT",
    phone: user.phone ?? existingUser?.phone ?? null,
    bio: user.bio ?? existingUser?.bio ?? null,
    isActive: preservedActive,
    isBanned: preservedBanned,
    isEmailVerified: user.isEmailVerified ?? true,
    instructorStatus:
      user.instructorStatus ?? existingUser?.instructorStatus ?? null,
    createdAt: user.createdAt || existingUser?.createdAt || new Date().toISOString(),
  };

  if (existingIdx !== -1) {
    db.users[existingIdx] = syncedDbUser;
    if (previousId && previousId !== user.id) {
      for (const enr of db.enrollments) {
        if (enr.userId === previousId) enr.userId = user.id;
      }
      for (const ord of db.orders) {
        if (ord.userId === previousId) ord.userId = user.id;
      }
      for (const rev of db.reviews) {
        if (rev.userId === previousId) rev.userId = user.id;
      }
      for (const inst of db.instructors) {
        if (inst.userId === previousId) inst.userId = user.id;
      }
    }
  } else {
    db.users.push(syncedDbUser);
  }

  const normalizedExternal = normalizeEnrolledCourses(externalEnrolledCourseIds);
  for (const courseId of normalizedExternal) {
    const exists = db.enrollments.some(
      (e) => e.userId === user.id && e.courseId === courseId
    );
    if (!exists) {
      db.enrollments.push({
        id: createId("enr"),
        userId: user.id,
        courseId,
        createdAt: new Date().toISOString(),
      });
    }
  }

  const mergedEnrolled = mergeEnrolledCourses(
    normalizedExternal,
    db.enrollments.filter((e) => e.userId === user.id).map((e) => e.courseId)
  );

  writeLocalDb(db, storage);
  safeStorageSetItem(storage, AUTH_TOKEN_KEY, signLocalToken(user.id));
  writeCachedSessionUser(storage, toPublicUser(syncedDbUser), mergedEnrolled);
  return mergedEnrolled;
}

export async function recordInstructorApplicationForSupabaseUser(
  payload: {
    userId: string;
    name: string;
    email: string;
    phone?: string | null;
    specialty: string;
    bio?: string;
  },
  storage: StorageAdapter = getDefaultStorage()
): Promise<InstructorApplication> {
  const db = readLocalDb(storage);
  const createdAt = new Date().toISOString();
  const application: InstructorApplication = {
    id: generateUuid(),
    userId: payload.userId,
    name: payload.name.trim(),
    email: payload.email.toLowerCase().trim(),
    phone: payload.phone ? payload.phone.trim() : null,
    specialty: payload.specialty.trim(),
    bio: (payload.bio ?? "").trim(),
    status: "pending",
    createdAt,
  };

  await insertSupabaseInstructor({
    id: application.id,
    user_id: application.userId,
    name: application.name,
    email: application.email,
    phone: application.phone,
    specialty: application.specialty,
    bio: application.bio,
    status: "pending",
    created_at: createdAt,
  });

  db.instructors.unshift(application);
  writeLocalDb(db, storage);
  return application;
}

function syncSupabaseUserRowIntoDb(
  db: DatabaseSchema,
  row: SupabaseUserRow
): { user: DbUser; enrolledCourseIds: string[] } {
  const normalizedEmail = String(row.email || "").toLowerCase().trim();
  const enrolledCourseIds = normalizeEnrolledCourses(row.enrolled_courses);
  const existingIdx = db.users.findIndex(
    (u) => u.id === row.id || u.email.toLowerCase() === normalizedEmail
  );
  const existingUser = existingIdx !== -1 ? db.users[existingIdx] : null;
  const resolvedRole = normalizeRole(row.role);
  const hasRemoteBanFlag =
    row.is_banned !== undefined && row.is_banned !== null
      ? Boolean(row.is_banned)
      : row.is_active !== undefined && row.is_active !== null
        ? !Boolean(row.is_active)
        : existingUser
          ? isUserBannedRecord(existingUser)
          : false;
  const isBanned = isAdminIdentity({ email: normalizedEmail, role: resolvedRole })
    ? false
    : hasRemoteBanFlag;
  const syncedUser: DbUser = {
    id: String(row.id),
    name: String(row.name || "کاربر"),
    email: normalizedEmail,
    passwordHash: String(row.password || ""),
    role: resolvedRole,
    phone: existingUser ? existingUser.phone : null,
    bio: existingUser ? existingUser.bio : null,
    isActive: !isBanned,
    isBanned,
    isEmailVerified: true,
    createdAt: row.created_at || new Date().toISOString(),
  };
  if (existingIdx !== -1) {
    db.users[existingIdx] = syncedUser;
  } else {
    db.users.push(syncedUser);
  }

  for (const courseId of enrolledCourseIds) {
    const exists = db.enrollments.some(
      (e) => e.userId === syncedUser.id && e.courseId === courseId
    );
    if (!exists) {
      db.enrollments.push({
        id: createId("enr"),
        userId: syncedUser.id,
        courseId,
        createdAt: new Date().toISOString(),
      });
    }
  }
  return { user: syncedUser, enrolledCourseIds };
}

export function isLocalUserBanned(
  id?: string | null,
  email?: string | null,
  storage: StorageAdapter = getDefaultStorage()
): boolean {
  try {
    const db = readLocalDb(storage);
    const normalizedEmail = String(email ?? "").trim().toLowerCase();
    const matched = db.users.find(
      (u) =>
        (id && u.id === id) ||
        (normalizedEmail && u.email.toLowerCase() === normalizedEmail)
    );
    return matched ? isUserBannedRecord(matched) : false;
  } catch {
    return false;
  }
}

let activeAppSessionUser: PublicUser | null = null;

export function setActiveAppSessionUser(user: PublicUser | null): void {
  activeAppSessionUser = user;
}

export function readCachedPlatformSettings(
  storage: StorageAdapter = getDefaultStorage()
): PlatformSettings {
  const authoritative = readAuthoritativeStoredSettings(storage);
  if (authoritative) {
    return authoritative;
  }
  try {
    const db = readLocalDb(storage);
    return mergePlatformSettings(db.settings);
  } catch {
    return { ...DEFAULT_PLATFORM_SETTINGS };
  }
}

export function readCachedAppSessionUser(
  storage: StorageAdapter = getDefaultStorage()
): { user: PublicUser; enrolledCourseIds: string[] } | null {
  const cached = readCachedSessionUser(storage);
  if (!cached || !cached.id || !cached.email) return null;
  const db = readLocalDb(storage);
  const fromDb = db.users.find(
    (u) => u.id === cached.id || u.email.toLowerCase() === cached.email.toLowerCase()
  );
  if (fromDb) {
    return {
      user: toPublicUser(fromDb),
      enrolledCourseIds: mergeEnrolledCourses(
        cached.enrolledCourseIds,
        db.enrollments.filter((e) => e.userId === fromDb.id).map((e) => e.courseId)
      ),
    };
  }
  return {
    user: {
      id: cached.id,
      name: cached.name,
      email: cached.email,
      role: cached.role,
      phone: null,
      bio: null,
      isEmailVerified: true,
      isActive: true,
      createdAt: cached.createdAt,
    },
    enrolledCourseIds: cached.enrolledCourseIds ?? [],
  };
}

function publicUserToDbUser(u: PublicUser): DbUser {
  return {
    id: u.id,
    name: u.name,
    email: u.email.toLowerCase().trim(),
    passwordHash: "",
    role: u.role,
    phone: u.phone ?? null,
    bio: u.bio ?? null,
    isActive: u.isActive !== false,
    isEmailVerified: u.isEmailVerified !== false,
    instructorStatus: u.instructorStatus ?? undefined,
    createdAt: u.createdAt || new Date().toISOString(),
  };
}

function getAuthenticatedUser(
  db: DatabaseSchema,
  storage: StorageAdapter,
  headers?: Record<string, string>
): DbUser | null {
  const authHeader = headers?.Authorization ?? headers?.authorization;
  const token = authHeader || storage.getItem(AUTH_TOKEN_KEY);
  const userId = parseLocalTokenUserId(token);

  if (userId) {
    const fromDb = db.users.find((u) => u.id === userId);
    if (fromDb) return fromDb;

    const cached = readCachedSessionUser(storage);
    if (cached && cached.id === userId) {
      return {
        id: cached.id,
        name: cached.name,
        email: cached.email,
        passwordHash: "",
        role: cached.role,
        phone: null,
        bio: null,
        isActive: true,
        isEmailVerified: true,
        createdAt: cached.createdAt,
      };
    }
  }

  // Fallback 1: Active in-memory app session from AuthContext (works even if supabase.auth.getUser() is null)
  if (activeAppSessionUser && activeAppSessionUser.id) {
    const existing = db.users.find(
      (u) =>
        u.id === activeAppSessionUser!.id ||
        u.email.toLowerCase() === activeAppSessionUser!.email.toLowerCase()
    );
    if (existing) {
      return {
        ...existing,
        role: activeAppSessionUser.role || existing.role,
        instructorStatus:
          activeAppSessionUser.instructorStatus ?? existing.instructorStatus,
      };
    }
    return publicUserToDbUser(activeAppSessionUser);
  }

  // Fallback 2: Cached localStorage session user (when no explicit Authorization header was passed)
  if (!authHeader) {
    const cached = readCachedSessionUser(storage);
    if (cached && cached.id) {
      const existing = db.users.find(
        (u) =>
          u.id === cached.id ||
          u.email.toLowerCase() === cached.email.toLowerCase()
      );
      if (existing) return existing;
      return {
        id: cached.id,
        name: cached.name,
        email: cached.email,
        passwordHash: "",
        role: cached.role,
        phone: null,
        bio: null,
        isActive: true,
        isEmailVerified: true,
        createdAt: cached.createdAt,
      };
    }
  }

  return null;
}

async function resolveLiveAuthenticatedSession(
  db: DatabaseSchema,
  storage: StorageAdapter,
  headers?: Record<string, string>,
  options?: { rejectIfBanned?: boolean }
): Promise<{ user: DbUser | null; enrolledCourseIds: string[] }> {
  const localUser = getAuthenticatedUser(db, storage, headers);
  if (!localUser) {
    return { user: null, enrolledCourseIds: [] };
  }

  const [sbRes, sbInstRes] = await Promise.all([
    localUser.email
      ? fetchSupabaseUserByEmail(localUser.email)
      : fetchSupabaseUserById(localUser.id),
    fetchSupabaseInstructorByUserOrEmail(localUser.id, localUser.email),
  ]);

  const instructorRow = sbInstRes.ok ? sbInstRes.data : null;

  if (sbRes.ok && sbRes.data) {
    const { user: synced, enrolledCourseIds } = syncSupabaseUserRowIntoDb(
      db,
      sbRes.data
    );
    const resolved = resolveInstructorApprovalState({
      email: synced.email,
      authMetaRole: synced.role,
      authMetaStatus: synced.instructorStatus,
      userRow: sbRes.data,
      instructorRow,
      adminEmail: ADMIN_EMAIL,
    });
    synced.role = resolved.role;
    if (resolved.instructorStatus) {
      synced.instructorStatus = resolved.instructorStatus;
    }
    if (
      isUserBannedRecord(synced) &&
      !isAdminIdentity({ email: synced.email, role: synced.role })
    ) {
      writeLocalDb(db, storage);
      if (options?.rejectIfBanned) {
        throw new LocalApiError(BANNED_ACCOUNT_MESSAGE, 403);
      }
      return { user: null, enrolledCourseIds: [] };
    }
    const localEnrolled = db.enrollments
      .filter((e) => e.userId === synced.id)
      .map((e) => e.courseId);
    const mergedEnrolled = mergeEnrolledCourses(enrolledCourseIds, localEnrolled);
    writeLocalDb(db, storage);
    writeCachedSessionUser(storage, toPublicUser(synced), mergedEnrolled);
    return { user: synced, enrolledCourseIds: mergedEnrolled };
  }

  if (
    isUserBannedRecord(localUser) &&
    !isAdminIdentity({ email: localUser.email, role: localUser.role })
  ) {
    if (options?.rejectIfBanned) {
      throw new LocalApiError(BANNED_ACCOUNT_MESSAGE, 403);
    }
    return { user: null, enrolledCourseIds: [] };
  }

  if (instructorRow) {
    const resolved = resolveInstructorApprovalState({
      email: localUser.email,
      authMetaRole: localUser.role,
      authMetaStatus: localUser.instructorStatus,
      instructorRow,
      adminEmail: ADMIN_EMAIL,
    });
    localUser.role = resolved.role;
    if (resolved.instructorStatus) {
      localUser.instructorStatus = resolved.instructorStatus;
    }
    writeLocalDb(db, storage);
  }

  const cached = readCachedSessionUser(storage);
  const localEnrolled = db.enrollments
    .filter((e) => e.userId === localUser.id)
    .map((e) => e.courseId);
  const mergedEnrolled = mergeEnrolledCourses(
    cached?.id === localUser.id ? cached.enrolledCourseIds : [],
    localEnrolled
  );
  return { user: localUser, enrolledCourseIds: mergedEnrolled };
}

function getInstructorProfileId(db: DatabaseSchema, user: DbUser): string | null {
  const emailLower = user.email.toLowerCase().trim();
  const profile = db.instructors.find(
    (inst) =>
      inst.userId === user.id ||
      (emailLower && inst.email.toLowerCase().trim() === emailLower)
  );
  return profile?.id ?? null;
}

function requireUser(
  db: DatabaseSchema,
  storage: StorageAdapter,
  headers?: Record<string, string>
): DbUser {
  const user = getAuthenticatedUser(db, storage, headers);
  if (!user) {
    throw new LocalApiError("برای ادامه ابتدا وارد حساب کاربری خود شوید.", 401);
  }
  if (isUserBannedRecord(user)) {
    throw new LocalApiError(BANNED_ACCOUNT_MESSAGE, 403);
  }
  return user;
}

function requireAdminUser(
  db: DatabaseSchema,
  storage: StorageAdapter,
  headers?: Record<string, string>
): DbUser {
  const user = requireUser(db, storage, headers);
  const isAdmin =
    user.role === "ADMIN" || user.email.toLowerCase() === ADMIN_EMAIL;
  if (!isAdmin) {
    throw new LocalApiError("دسترسی محدود به مدیر سیستم است.", 403);
  }
  return user;
}

function requireAdminOrApprovedInstructor(
  db: DatabaseSchema,
  storage: StorageAdapter,
  headers?: Record<string, string>
): DbUser {
  const user = requireUser(db, storage, headers);
  if (user.role === "ADMIN" || user.email.toLowerCase() === ADMIN_EMAIL) {
    return user;
  }
  const app = db.instructors.find(
    (inst) =>
      inst.userId === user.id ||
      inst.email.toLowerCase() === user.email.toLowerCase()
  );
  if (
    user.role === "INSTRUCTOR" &&
    (user.instructorStatus === "approved" || app?.status === "approved")
  ) {
    return user;
  }
  if (app?.status === "pending" || user.instructorStatus === "pending") {
    throw new LocalApiError(
      "حساب مدرس شما هنوز توسط مدیریت تایید نشده است. پس از تایید، امکان انتشار دوره فعال می‌شود.",
      403
    );
  }
  throw new LocalApiError(
    "انتشار یا ویرایش دوره تنها برای مدیریت و مدرسان تاییدشده مجاز است.",
    403
  );
}

function parseBody(body: BodyInit | null | undefined): Record<string, any> {
  if (!body) return {};
  if (typeof body === "string") {
    try {
      return JSON.parse(body) as Record<string, any>;
    } catch {
      return {};
    }
  }
  return {};
}

export async function dispatchLocalApiRequest<T>(
  url: string,
  options: RequestInit = {},
  storage: StorageAdapter = getDefaultStorage()
): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const headers = (options.headers as Record<string, string>) || {};
  const body = parseBody(options.body);

  const [pathname, rawQuery = ""] = url.split("?");
  const params = new URLSearchParams(rawQuery);
  const db = readLocalDb(storage);

  // --- HEALTH ---
  if (method === "GET" && pathname === "/api/health") {
    return { ok: true } as T;
  }

  // --- BOOTSTRAP ---
  if (method === "GET" && pathname === "/api/bootstrap") {
    await hydrateCatalogFromSupabase(db, storage);
    const { user, enrolledCourseIds } = await resolveLiveAuthenticatedSession(
      db,
      storage,
      headers
    );
    const categories = db.categories.map((cat) => ({
      ...cat,
      coursesCount: db.courses.filter(
        (c) => c.categoryId === cat.id && isCoursePubliclyVisible(c)
      ).length,
    }));
    return {
      categories,
      user: user ? toPublicUser(user) : null,
      enrolledCourseIds,
      settings: mergePlatformSettings(db.settings),
    } as T;
  }

  // --- AUTH ---
  if (method === "POST" && pathname === "/api/auth/login") {
    const { email, password } = body;
    const identifier = String(email ?? body.identifier ?? "").trim();
    if (!identifier || !password) {
      throw new LocalApiError(
        "لطفاً ایمیل، شماره موبایل یا نام کاربری و رمز عبور را وارد کنید.",
        400
      );
    }
    const normalizedIdentifier = identifier.toLowerCase();
    const rawPassword = String(password);

    let user: DbUser;
    let enrolledCourseIds: string[] = [];

    if (normalizedIdentifier === ADMIN_EMAIL) {
      user = authenticateAdminLogin(identifier, rawPassword, db);
      const sbAdmin = await fetchSupabaseUserByEmail(ADMIN_EMAIL);
      if (sbAdmin.ok && sbAdmin.data) {
        const synced = syncSupabaseUserRowIntoDb(db, sbAdmin.data);
        user = { ...synced.user, role: "ADMIN" };
        enrolledCourseIds = synced.enrolledCourseIds;
      } else if (sbAdmin.ok && !sbAdmin.data) {
        await insertSupabaseUser({
          id: generateUuid(),
          name: user.name,
          email: ADMIN_EMAIL,
          password: user.passwordHash,
          role: "ADMIN",
          enrolled_courses: [],
          created_at: user.createdAt,
        });
      }
      writeLocalDb(db, storage);
      const localEnrolled = db.enrollments
        .filter((e) => e.userId === user.id)
        .map((e) => e.courseId);
      enrolledCourseIds = mergeEnrolledCourses(enrolledCourseIds, localEnrolled);
    } else {
      // Allow login by email, phone, or username
      const localAliasMatch = db.users.find(
        (u) =>
          u.role !== "ADMIN" &&
          (u.email.toLowerCase() === normalizedIdentifier ||
            (u.phone && u.phone.trim() === identifier) ||
            (u.username && u.username.toLowerCase() === normalizedIdentifier))
      );
      const lookupEmail = localAliasMatch?.email || normalizedIdentifier;
      const sbLookup = await fetchSupabaseUserByEmail(lookupEmail);
      if (sbLookup.ok && sbLookup.data) {
        const row = sbLookup.data;
        if (isUserBannedRecord(row)) {
          throw new LocalApiError(BANNED_ACCOUNT_MESSAGE, 403);
        }
        const passwordMatches =
          verifyPasswordSync(rawPassword, String(row.password || "")) ||
          String(row.password || "") === rawPassword;
        if (!passwordMatches) {
          throw new LocalApiError("رمز عبور اشتباه است.", 401);
        }
        const synced = syncSupabaseUserRowIntoDb(db, row);
        user = synced.user;
        enrolledCourseIds = synced.enrolledCourseIds;
        writeLocalDb(db, storage);
      } else if (localAliasMatch) {
        if (isUserBannedRecord(localAliasMatch)) {
          throw new LocalApiError(BANNED_ACCOUNT_MESSAGE, 403);
        }
        if (!verifyPasswordSync(rawPassword, localAliasMatch.passwordHash)) {
          throw new LocalApiError("رمز عبور اشتباه است.", 401);
        }
        user = localAliasMatch;
        enrolledCourseIds = db.enrollments
          .filter((e) => e.userId === user.id)
          .map((e) => e.courseId);
      } else {
        throw new LocalApiError(
          "کاربری با این مشخصات ثبت‌نام نکرده است. لطفاً ابتدا ثبت‌نام کنید.",
          401
        );
      }
    }

    // Attach latest instructor status if present
    const instApp = db.instructors.find(
      (i) =>
        i.userId === user.id ||
        i.email.toLowerCase() === user.email.toLowerCase()
    );
    if (instApp) {
      user.instructorStatus = instApp.status;
      if (instApp.status === "approved" && user.role === "STUDENT") {
        user.role = "INSTRUCTOR";
      }
    }

    const token = signLocalToken(user.id);
    safeStorageSetItem(storage, AUTH_TOKEN_KEY, token);
    writeCachedSessionUser(storage, toPublicUser(user), enrolledCourseIds);
    return {
      user: toPublicUser(user),
      enrolledCourseIds,
      token,
    } as T;
  }

  if (method === "POST" && pathname === "/api/auth/register") {
    if (!mergePlatformSettings(db.settings).allowRegistration) {
      throw new LocalApiError(
        "ثبت‌نام کاربران جدید در حال حاضر توسط مدیریت متوقف شده است.",
        403
      );
    }
    const { name, email, password, phone, username } = body;
    if (!name?.trim() || !password || String(password).length < 6) {
      throw new LocalApiError(
        "نام و رمز عبور حداقل ۶ کاراکتری الزامی است.",
        400
      );
    }

    const rawEmail = String(email ?? "").toLowerCase().trim();
    const cleanPhone = phone ? String(phone).trim() : "";
    const cleanUsername = username ? String(username).trim() : "";

    // Email is optional on student registration; generate unique synthetic identifier if omitted
    const syntheticBase =
      cleanUsername.replace(/[^a-zA-Z0-9._-]/g, "").toLowerCase() ||
      cleanPhone.replace(/[^0-9]/g, "") ||
      `student_${Date.now().toString(36)}`;
    const normalizedEmail = rawEmail || `${syntheticBase}@member.codeacademy.ir`;

    if (normalizedEmail === ADMIN_EMAIL) {
      throw new LocalApiError(
        "امکان ثبت‌نام با ایمیل اختصاصی مدیر سیستم وجود ندارد.",
        403
      );
    }

    const existingSb = await fetchSupabaseUserByEmail(normalizedEmail);
    if (existingSb.ok && existingSb.data) {
      throw new LocalApiError("این حساب کاربری قبلاً ثبت شده است.", 409);
    }
    if (
      !existingSb.ok &&
      db.users.some(
        (u) =>
          u.email.toLowerCase() === normalizedEmail ||
          (cleanUsername &&
            u.username?.toLowerCase() === cleanUsername.toLowerCase()) ||
          (cleanPhone && u.phone === cleanPhone)
      )
    ) {
      throw new LocalApiError("این مشخصات کاربری قبلاً ثبت شده است.", 409);
    }

    const createdAt = new Date().toISOString();
    const hashedPassword = hashPasswordSync(String(password));
    const userId = generateUuid();
    const sbRow: SupabaseUserRow = {
      id: userId,
      name: String(name).trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: "STUDENT",
      enrolled_courses: [],
      created_at: createdAt,
    };

    const insertRes = await insertSupabaseUser(sbRow);
    if (!insertRes.ok && insertRes.code === "23505") {
      throw new LocalApiError("این ایمیل قبلاً ثبت شده است.", 409);
    }

    const finalRow = insertRes.ok ? insertRes.data : sbRow;
    const newUser: DbUser = {
      id: String(finalRow.id || userId),
      name: String(finalRow.name || name).trim(),
      email: normalizedEmail,
      username: cleanUsername || null,
      passwordHash: hashedPassword,
      role: normalizeRole(finalRow.role),
      phone: cleanPhone || null,
      bio: null,
      isActive: true,
      isEmailVerified: Boolean(rawEmail),
      createdAt: finalRow.created_at || createdAt,
    };
    const dupIdx = db.users.findIndex(
      (u) => u.email.toLowerCase() === normalizedEmail
    );
    if (dupIdx !== -1) {
      db.users[dupIdx] = newUser;
    } else {
      db.users.push(newUser);
    }
    writeLocalDb(db, storage);
    const token = signLocalToken(newUser.id);
    safeStorageSetItem(storage, AUTH_TOKEN_KEY, token);
    writeCachedSessionUser(storage, toPublicUser(newUser), []);
    return {
      user: toPublicUser(newUser),
      enrolledCourseIds: [],
      token,
    } as T;
  }

  // --- INSTRUCTOR REGISTRATION ---
  if (method === "POST" && pathname === "/api/auth/register-instructor") {
    const { name, email, password, phone, specialty, bio } = body;
    if (
      !name?.trim() ||
      !specialty?.trim() ||
      !password ||
      String(password).length < 6
    ) {
      throw new LocalApiError(
        "نام، حوزه تخصصی و رمز عبور حداقل ۶ کاراکتری برای ثبت‌نام مدرس الزامی است.",
        400
      );
    }
    const cleanPhone = phone ? String(phone).trim() : "";
    const rawEmail = String(email ?? "").toLowerCase().trim();
    const normalizedEmail =
      rawEmail ||
      `instructor_${cleanPhone.replace(/[^0-9]/g, "") || Date.now().toString(36)}@instructor.codeacademy.ir`;

    if (normalizedEmail === ADMIN_EMAIL) {
      throw new LocalApiError(
        "امکان ثبت‌نام مدرس با ایمیل مدیر سیستم وجود ندارد.",
        403
      );
    }

    const createdAt = new Date().toISOString();
    const hashedPassword = hashPasswordSync(String(password));
    const userId = generateUuid();

    const sbUserRes = await insertSupabaseUser({
      id: userId,
      name: String(name).trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: "STUDENT",
      enrolled_courses: [],
      created_at: createdAt,
    });

    const resolvedUserId =
      sbUserRes.ok && sbUserRes.data ? String(sbUserRes.data.id) : userId;

    const newUser: DbUser = {
      id: resolvedUserId,
      name: String(name).trim(),
      email: normalizedEmail,
      passwordHash: hashedPassword,
      role: "STUDENT",
      phone: cleanPhone || null,
      bio: bio ? String(bio).trim() : null,
      isActive: true,
      isEmailVerified: Boolean(rawEmail),
      instructorStatus: "pending",
      createdAt,
    };

    const existingUserIdx = db.users.findIndex(
      (u) => u.email.toLowerCase() === normalizedEmail
    );
    if (existingUserIdx !== -1) {
      db.users[existingUserIdx] = newUser;
    } else {
      db.users.push(newUser);
    }

    const application: InstructorApplication = {
      id: generateUuid(),
      userId: resolvedUserId,
      name: String(name).trim(),
      email: normalizedEmail,
      phone: cleanPhone || null,
      specialty: String(specialty).trim(),
      bio: String(bio ?? "").trim(),
      status: "pending",
      createdAt,
    };

    await insertSupabaseInstructor({
      id: application.id,
      user_id: application.userId,
      name: application.name,
      email: application.email,
      phone: application.phone,
      specialty: application.specialty,
      bio: application.bio,
      status: "pending",
      created_at: createdAt,
    });

    db.instructors.unshift(application);
    writeLocalDb(db, storage);

    const token = signLocalToken(newUser.id);
    safeStorageSetItem(storage, AUTH_TOKEN_KEY, token);
    writeCachedSessionUser(storage, toPublicUser(newUser), []);

    return {
      user: toPublicUser(newUser),
      application,
      enrolledCourseIds: [],
      token,
    } as T;
  }

  if (method === "POST" && pathname === "/api/auth/logout") {
    storage.removeItem(AUTH_TOKEN_KEY);
    storage.removeItem(SESSION_USER_KEY);
    return { ok: true } as T;
  }

  if (method === "POST" && pathname === "/api/auth/logout-all") {
    storage.removeItem(AUTH_TOKEN_KEY);
    storage.removeItem(SESSION_USER_KEY);
    return { ok: true } as T;
  }

  if (method === "POST" && pathname === "/api/auth/refresh") {
    const user = getAuthenticatedUser(db, storage, headers);
    if (!user) {
      throw new LocalApiError("نشست منقضی شده است.", 401);
    }
    return { ok: true, user: toPublicUser(user) } as T;
  }

  if (method === "GET" && pathname === "/api/auth/sessions") {
    const user = requireUser(db, storage, headers);
    return {
      sessions: [
        {
          id: `ses_local_${user.id}`,
          userAgent:
            typeof navigator !== "undefined" ? navigator.userAgent : "Browser",
          ipAddress: "127.0.0.1",
          createdAt: new Date().toISOString(),
          expiresAt: new Date(
            Date.now() + 30 * 24 * 60 * 60 * 1000
          ).toISOString(),
          isCurrent: true,
        },
      ],
    } as T;
  }

  if (method === "DELETE" && /^\/api\/auth\/sessions\/[^/]+$/.test(pathname)) {
    requireUser(db, storage, headers);
    return { ok: true } as T;
  }

  if (method === "POST" && pathname === "/api/auth/verify/request") {
    requireUser(db, storage, headers);
    return {
      ok: true,
      devCode: "123456",
      message: "کد تایید آزمایشی (حالت آفلاین): 123456",
    } as T;
  }

  if (method === "POST" && pathname === "/api/auth/verify/confirm") {
    const currentUser = requireUser(db, storage, headers);
    const idx = db.users.findIndex((u) => u.id === currentUser.id);
    if (idx !== -1) {
      db.users[idx].isEmailVerified = true;
      writeLocalDb(db, storage);
      return { user: toPublicUser(db.users[idx]) } as T;
    }
    return { user: toPublicUser(currentUser) } as T;
  }

  if (
    (method === "PATCH" || method === "POST") &&
    pathname === "/api/auth/password/change"
  ) {
    const currentUser = requireUser(db, storage, headers);
    const { currentPassword, newPassword } = body;
    if (!newPassword || String(newPassword).length < 6) {
      throw new LocalApiError("رمز عبور جدید باید حداقل ۶ کاراکتر باشد.", 400);
    }
    const idx = db.users.findIndex((u) => u.id === currentUser.id);
    const existingHash =
      idx !== -1 ? db.users[idx].passwordHash : currentUser.passwordHash;
    if (
      currentPassword &&
      existingHash &&
      !verifyPasswordSync(String(currentPassword), existingHash) &&
      existingHash !== String(currentPassword)
    ) {
      throw new LocalApiError("رمز عبور فعلی اشتباه است.", 400);
    }
    const nextHash = hashPasswordSync(String(newPassword));
    if (idx !== -1) {
      db.users[idx].passwordHash = nextHash;
      writeLocalDb(db, storage);
    }
    await updateSupabaseUserByEmail(currentUser.email, { password: nextHash });
    return { ok: true } as T;
  }

  if (method === "POST" && pathname === "/api/auth/password/forgot") {
    return {
      ok: true,
      devCode: "654321",
      message: "کد بازیابی رمز عبور (حالت آفلاین): 654321",
    } as T;
  }

  if (method === "POST" && pathname === "/api/auth/password/reset") {
    const { email, newPassword } = body;
    const normalizedEmail = String(email ?? "").toLowerCase().trim();
    if (!newPassword || String(newPassword).length < 6) {
      throw new LocalApiError("رمز عبور جدید باید حداقل ۶ کاراکتر باشد.", 400);
    }
    const nextHash = hashPasswordSync(String(newPassword));
    const sbReset = await updateSupabaseUserByEmail(normalizedEmail, {
      password: nextHash,
    });
    const idx = db.users.findIndex(
      (u) => u.email.toLowerCase() === normalizedEmail
    );
    if ((!sbReset.ok || !sbReset.data) && idx === -1) {
      throw new LocalApiError("کاربری با این ایمیل یافت نشد.", 404);
    }
    if (idx !== -1) {
      db.users[idx].passwordHash = nextHash;
      writeLocalDb(db, storage);
    }
    return { ok: true } as T;
  }

  if (method === "GET" && pathname === "/api/auth/me") {
    const { user, enrolledCourseIds } = await resolveLiveAuthenticatedSession(
      db,
      storage,
      headers
    );
    if (!user) {
      return { user: null, enrolledCourseIds: [] } as T;
    }
    return { user: toPublicUser(user), enrolledCourseIds } as T;
  }

  if (method === "PUT" && pathname === "/api/profile") {
    const currentUser = requireUser(db, storage, headers);
    const { name, phone, bio } = body;
    if (!name?.trim()) {
      throw new LocalApiError("نام و نام خانوادگی نمی‌تواند خالی باشد.", 400);
    }
    const trimmedName = String(name).trim();
    await updateSupabaseUserByEmail(currentUser.email, { name: trimmedName });
    const idx = db.users.findIndex((u) => u.id === currentUser.id);
    if (idx !== -1) {
      db.users[idx] = {
        ...db.users[idx],
        name: trimmedName,
        phone: phone ? String(phone).trim() : null,
        bio: bio ? String(bio).trim() : null,
      };
      writeLocalDb(db, storage);
      const enrolledIds = db.enrollments
        .filter((e) => e.userId === db.users[idx].id)
        .map((e) => e.courseId);
      writeCachedSessionUser(storage, toPublicUser(db.users[idx]), enrolledIds);
      return { user: toPublicUser(db.users[idx]) } as T;
    }
    const updatedUser: PublicUser = {
      ...toPublicUser(currentUser),
      name: trimmedName,
      phone: phone ? String(phone).trim() : null,
      bio: bio ? String(bio).trim() : null,
    };
    writeCachedSessionUser(storage, updatedUser, []);
    return { user: updatedUser } as T;
  }

  // --- COURSES PUBLIC ---
  if (method === "GET" && pathname === "/api/courses/search") {
    await hydrateCatalogFromSupabase(db, storage);
    const q = (params.get("q") ?? "").trim().toLowerCase();
    if (q.length < 2) {
      return { courses: [] } as T;
    }
    const matches = db.courses
      .filter(
        (c) =>
          isCoursePubliclyVisible(c) &&
          (c.title.toLowerCase().includes(q) ||
            c.shortDesc.toLowerCase().includes(q) ||
            c.instructorName.toLowerCase().includes(q))
      )
      .slice(0, 6)
      .map((c) => serializeCourseSummary(c, db));
    return { courses: matches } as T;
  }

  if (method === "GET" && pathname === "/api/courses") {
    await hydrateCatalogFromSupabase(db, storage);
    const categorySlug = (params.get("category") ?? "").trim();
    const level = (params.get("level") ?? "").trim();
    const priceType = (params.get("price") ?? "").trim();
    const sort = (params.get("sort") ?? "newest").trim();
    const q = (params.get("q") ?? "").trim().toLowerCase();
    const featured = params.get("featured") === "true";
    const includeUnpublished = params.get("includeUnpublished") === "true";
    const scope = (params.get("scope") ?? "").trim().toLowerCase();

    const user = getAuthenticatedUser(db, storage, headers);
    const isAdminViewer =
      includeUnpublished &&
      scope !== "instructor" &&
      isAdminIdentity(user);
    const isInstructorScoped =
      (scope === "instructor" || includeUnpublished) &&
      Boolean(user) &&
      !isAdminViewer;
    const instructorProfileId =
      user && isInstructorScoped ? getInstructorProfileId(db, user) : null;

    let filtered = db.courses.filter((c) => {
      if (isAdminViewer) return true;
      if (isInstructorScoped && user) {
        if (isUserBannedRecord(user)) return false;
        return isCourseOwnedByInstructor(c, {
          id: user.id,
          email: user.email,
          role: user.role,
          instructorProfileId,
        });
      }
      return isCoursePubliclyVisible(c);
    });
    if (featured) {
      filtered = filtered.filter((c) => c.isFeatured);
    }
    if (categorySlug) {
      const cat = db.categories.find((catItem) => catItem.slug === categorySlug);
      filtered = cat ? filtered.filter((c) => c.categoryId === cat.id) : [];
    }
    if (level) {
      filtered = filtered.filter((c) => c.level === level);
    }
    if (priceType === "free") {
      filtered = filtered.filter((c) => (c.discountPrice ?? c.price) === 0);
    } else if (priceType === "paid") {
      filtered = filtered.filter((c) => (c.discountPrice ?? c.price) > 0);
    }
    if (q) {
      filtered = filtered.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.shortDesc.toLowerCase().includes(q) ||
          c.instructorName.toLowerCase().includes(q)
      );
    }

    filtered.sort((a, b) => {
      if (sort === "popular") return b.studentsCount - a.studentsCount;
      if (sort === "cheapest") {
        return (a.discountPrice ?? a.price) - (b.discountPrice ?? b.price);
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    return {
      courses: filtered.map((c) => serializeCourseSummary(c, db)),
    } as T;
  }

  // POST /api/courses/:id/reviews
  const reviewMatch = pathname.match(/^\/api\/courses\/([^/]+)\/reviews$/);
  if (method === "POST" && reviewMatch) {
    if (!mergePlatformSettings(db.settings).allowReviews) {
      throw new LocalApiError(
        "ثبت دیدگاه جدید در حال حاضر توسط مدیریت غیرفعال شده است.",
        403
      );
    }
    const courseId = decodeURIComponent(reviewMatch[1]);
    const currentUser = requireUser(db, storage, headers);
    const { rating, comment } = body;
    if (!comment || !String(comment).trim()) {
      throw new LocalApiError("متن دیدگاه نمی‌تواند خالی باشد.", 400);
    }
    const courseIdx = db.courses.findIndex((c) => c.id === courseId);
    if (courseIdx === -1) {
      throw new LocalApiError("دوره یافت نشد.", 404);
    }
    const numericRating = Math.min(5, Math.max(1, Number(rating) || 5));
    const reviewId = generateUuid();
    const createdAt = new Date().toISOString();
    const authorRole: UserRole =
      currentUser.email.toLowerCase() === ADMIN_EMAIL
        ? "ADMIN"
        : currentUser.role;

    const isAdminAuthor = authorRole === "ADMIN";
    const initialStatus: "PENDING" | "APPROVED" = isAdminAuthor
      ? "APPROVED"
      : "PENDING";

    const review: DbReview = {
      id: reviewId,
      courseId: db.courses[courseIdx].id,
      userId: currentUser.id,
      userName: currentUser.name,
      authorRole,
      rating: numericRating,
      comment: String(comment).trim(),
      status: initialStatus,
      createdAt,
    };

    await insertSupabaseCourseReview({
      id: reviewId,
      course_id: review.courseId,
      user_id: review.userId,
      user_name: currentUser.name,
      author_role: authorRole,
      rating: numericRating,
      comment: review.comment,
      status: initialStatus.toLowerCase(),
      created_at: createdAt,
    });

    db.reviews.unshift(review);
    const stats = computeCourseRatingStats(db.reviews, db.courses[courseIdx].id);
    db.courses[courseIdx].rating = stats.averageRating ?? 0;
    writeLocalDb(db, storage);
    dispatchRealtimeUpdate("course_reviews", "INSERT");
    return {
      review: { ...review, userName: currentUser.name, authorRole },
      rating: db.courses[courseIdx].rating,
      reviewCount: stats.reviewCount,
    } as T;
  }

  // GET /api/courses/:slug
  const courseDetailMatch = pathname.match(/^\/api\/courses\/([^/]+)$/);
  if (method === "GET" && courseDetailMatch) {
    await hydrateCatalogFromSupabase(db, storage);
    const slugParam = decodeURIComponent(courseDetailMatch[1]);
    const { user, enrolledCourseIds } = await resolveLiveAuthenticatedSession(
      db,
      storage,
      headers
    );
    const course = db.courses.find(
      (c) => c.slug === slugParam || c.id === slugParam
    );
    const isAdminPreview =
      user?.role === "ADMIN" && user.email.toLowerCase() === ADMIN_EMAIL;
    const isInstructorOwner =
      user?.role === "INSTRUCTOR" &&
      course &&
      (course.instructorId === user.id ||
        course.instructorName.toLowerCase() === user.name.toLowerCase());
    if (
      !course ||
      (!isCoursePubliclyVisible(course) && !isAdminPreview && !isInstructorOwner)
    ) {
      throw new LocalApiError("دوره مورد نظر یافت نشد.", 404);
    }

    const isEnrolled = course.fullAccess
      ? true
      : user
        ? enrolledCourseIds.includes(course.id) || user.role === "ADMIN"
        : false;

    const sbRevRes = await fetchSupabaseCourseReviewsByCourse(course.id);
    if (sbRevRes.ok && sbRevRes.data.length > 0) {
      for (const remoteRev of sbRevRes.data) {
        const idx = db.reviews.findIndex((r) => r.id === remoteRev.id);
        if (idx !== -1) {
          db.reviews[idx] = { ...db.reviews[idx], ...remoteRev };
        } else {
          db.reviews.unshift(remoteRev);
        }
      }
      writeLocalDb(db, storage);
    }

    const reviews = db.reviews
      .filter(
        (r) =>
          r.courseId === course.id &&
          normalizeReviewStatus(r.status) === "APPROVED"
      )
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
      .map((r) => {
        const author = db.users.find((u) => u.id === r.userId);
        return {
          ...r,
          userName: r.userName ?? author?.name ?? "کاربر کدآکادمی",
          authorRole: r.authorRole ?? author?.role ?? "STUDENT",
        };
      });

    const summary = serializeCourseSummary(course, db);
    const detail: CourseDetail = {
      ...summary,
      description: course.description,
      previewVideoUrl: course.previewVideoUrl,
      prerequisites: course.prerequisites,
      language: course.language,
      instructorBio: course.instructorBio,
      chapters: course.chapters.map((ch) => ({
        ...ch,
        lessons: ch.lessons.map((les) => ({
          ...les,
          codeSnippet: les.isFree || isEnrolled ? les.codeSnippet : "",
          attachments:
            les.isFree || isEnrolled ? les.attachments ?? [] : [],
        })),
      })),
      reviews,
      isEnrolled,
    };

    return { course: detail } as T;
  }

  // --- COUPONS & CHECKOUT ---
  if (method === "POST" && pathname === "/api/coupons/validate") {
    // Sync latest discount codes & settings live from Supabase before validating
    const [remoteCoupons, remoteSettings] = await Promise.all([
      fetchAllSupabaseDiscountCodes(),
      fetchSupabaseSiteSettings(),
    ]);
    if (remoteSettings.ok && remoteSettings.data) {
      db.settings = mergePlatformSettings({
        ...db.settings,
        ...remoteSettings.data,
      });
    }
    if (remoteCoupons.ok) {
      const mergedByCode = new Map(
        db.discountCodes.map((d) => [d.code.toUpperCase(), d])
      );
      for (const rc of remoteCoupons.data) {
        mergedByCode.set(rc.code.toUpperCase(), rc);
      }
      db.discountCodes = Array.from(mergedByCode.values());
      writeLocalDb(db, storage);
    }

    if (!mergePlatformSettings(db.settings).allowCoupons) {
      throw new LocalApiError(
        "استفاده از کد تخفیف در حال حاضر توسط مدیریت غیرفعال شده است.",
        400
      );
    }
    const code = String(body?.code ?? "").trim().toUpperCase();
    if (!code) {
      throw new LocalApiError("لطفاً کد تخفیف را وارد کنید.", 400);
    }
    const discount = db.discountCodes.find((d) => d.code === code);
    const check = validateDiscountEligibility(discount);
    if (!check.valid || !discount) {
      throw new LocalApiError(
        check.valid ? "کد نامعتبر" : check.error,
        400
      );
    }
    return {
      coupon: {
        code: discount.code,
        type: discount.type,
        value: discount.value,
      },
    } as T;
  }

  if (method === "POST" && pathname === "/api/checkout/initiate") {
    const currentUser = requireUser(db, storage, headers);
    const { courseIds, couponCode } = body;
    if (!Array.isArray(courseIds) || courseIds.length === 0) {
      throw new LocalApiError("سبد خرید شما خالی است.", 400);
    }
    const selectedCourses = db.courses.filter((c) => courseIds.includes(c.id));
    if (selectedCourses.length === 0) {
      throw new LocalApiError("دوره‌های انتخاب شده یافت نشدند.", 404);
    }

    let appliedCoupon = null;
    if (couponCode) {
      const candidate = db.discountCodes.find(
        (d) => d.code === String(couponCode).trim().toUpperCase()
      );
      if (validateDiscountEligibility(candidate).valid && candidate) {
        appliedCoupon = {
          code: candidate.code,
          type: candidate.type,
          value: candidate.value,
        };
      }
    }

    const totals = calculateCartTotals(
      selectedCourses.map((c) => ({
        price: c.price,
        discountPrice: c.discountPrice,
      })),
      appliedCoupon
    );

    const orderId = generateUuid();
    const createdAt = new Date().toISOString();
    const orderNumber = `ORD-${Math.floor(100000 + Math.random() * 900000)}`;
    const orderItemsPayload = selectedCourses.map((c) => ({
      id: createId("ori"),
      courseId: c.id,
      courseTitle: c.title,
      courseSlug: c.slug,
      courseThumbnail: c.thumbnail,
      price: c.discountPrice !== null ? c.discountPrice : c.price,
    }));

    const order: DbOrder = {
      id: orderId,
      orderNumber,
      userId: currentUser.id,
      totalAmount: totals.subtotal,
      discountAmount: totals.subtotal - totals.finalTotal,
      finalAmount: totals.finalTotal,
      status: "PENDING",
      paymentRef: null,
      couponCode: appliedCoupon ? appliedCoupon.code : null,
      items: orderItemsPayload.map((item) => ({
        id: item.id,
        courseId: item.courseId,
        price: item.price,
      })),
      createdAt,
    };

    await insertSupabaseOrder({
      id: orderId,
      user_email: currentUser.email,
      user_name: currentUser.name,
      items: orderItemsPayload,
      total_amount: totals.finalTotal,
      status: "PENDING",
      created_at: createdAt,
    });

    db.orders.push(order);
    writeLocalDb(db, storage);

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      finalAmount: order.finalAmount,
    } as T;
  }

  if (method === "POST" && pathname === "/api/checkout/verify") {
    const currentUser = requireUser(db, storage, headers);
    const { orderId, status } = body;
    const orderIdx = db.orders.findIndex(
      (o) => o.id === orderId && o.userId === currentUser.id
    );
    if (orderIdx === -1) {
      throw new LocalApiError("سفارش یافت نشد.", 404);
    }

    const order = db.orders[orderIdx];
    if (order.status === "COMPLETED") {
      return {
        success: true,
        orderNumber: order.orderNumber,
        paymentRef: order.paymentRef,
      } as T;
    }

    if (status === "FAILED") {
      db.orders[orderIdx].status = "FAILED";
      writeLocalDb(db, storage);
      await updateSupabaseOrderStatus(order.id, "FAILED");
      return { success: false, orderNumber: order.orderNumber } as T;
    }

    const paymentRef = `ZP-${Math.floor(10000000 + Math.random() * 90000000)}`;
    db.orders[orderIdx].status = "COMPLETED";
    db.orders[orderIdx].paymentRef = paymentRef;

    if (order.couponCode) {
      const cIdx = db.discountCodes.findIndex(
        (d) => d.code === order.couponCode
      );
      if (cIdx !== -1) {
        db.discountCodes[cIdx].usedCount += 1;
      }
    }

    const newlyEnrolledCourseIds: string[] = [];
    for (const item of order.items) {
      const exists = db.enrollments.some(
        (e) => e.userId === order.userId && e.courseId === item.courseId
      );
      if (!exists) {
        db.enrollments.push({
          id: createId("enr"),
          userId: order.userId,
          courseId: item.courseId,
          createdAt: new Date().toISOString(),
        });
        const crsIdx = db.courses.findIndex((c) => c.id === item.courseId);
        if (crsIdx !== -1) {
          db.courses[crsIdx].studentsCount += 1;
        }
      }
      newlyEnrolledCourseIds.push(item.courseId);
    }

    // Sync completed order & merged enrolled_courses to Supabase
    const orderUpdateRes = await updateSupabaseOrderStatus(order.id, "COMPLETED");
    if (!orderUpdateRes.ok || !orderUpdateRes.data) {
      const itemsPayload = order.items.map((item) => {
        const c = db.courses.find((crs) => crs.id === item.courseId);
        return {
          id: item.id,
          courseId: item.courseId,
          courseTitle: c?.title ?? "دوره آموزشی",
          courseSlug: c?.slug ?? "",
          courseThumbnail: c?.thumbnail ?? "",
          price: item.price,
        };
      });
      await insertSupabaseOrder({
        id: order.id,
        user_email: currentUser.email,
        user_name: currentUser.name,
        items: itemsPayload,
        total_amount: order.finalAmount,
        status: "COMPLETED",
        created_at: order.createdAt,
      });
    }

    const existingLocalEnrolled = db.enrollments
      .filter((e) => e.userId === currentUser.id)
      .map((e) => e.courseId);
    const sbUserRes = await fetchSupabaseUserByEmail(currentUser.email);
    const existingRemoteEnrolled =
      sbUserRes.ok && sbUserRes.data
        ? normalizeEnrolledCourses(sbUserRes.data.enrolled_courses)
        : [];
    const mergedEnrolled = mergeEnrolledCourses(
      existingRemoteEnrolled,
      mergeEnrolledCourses(existingLocalEnrolled, newlyEnrolledCourseIds)
    );

    if (sbUserRes.ok && sbUserRes.data) {
      await updateSupabaseUserById(sbUserRes.data.id, {
        enrolled_courses: mergedEnrolled,
      });
    } else {
      await updateSupabaseUserByEmail(currentUser.email, {
        enrolled_courses: mergedEnrolled,
      });
    }

    if (order.couponCode) {
      const cIdx = db.discountCodes.findIndex(
        (d) => d.code === order.couponCode
      );
      if (cIdx !== -1) {
        await upsertSupabaseDiscountCode(db.discountCodes[cIdx]);
      }
    }

    writeLocalDb(db, storage);
    writeCachedSessionUser(storage, toPublicUser(currentUser), mergedEnrolled);
    dispatchRealtimeUpdate("orders", "UPDATE");
    dispatchRealtimeUpdate("users", "UPDATE");
    return {
      success: true,
      orderNumber: order.orderNumber,
      paymentRef,
      enrolledCourseIds: mergedEnrolled,
    } as T;
  }

  // --- STUDENT DASHBOARD ---
  if (method === "GET" && pathname === "/api/student/dashboard") {
    const { user: liveUser, enrolledCourseIds: liveEnrolledIds } =
      await resolveLiveAuthenticatedSession(db, storage, headers, {
        rejectIfBanned: true,
      });
    const currentUser = liveUser ?? requireUser(db, storage, headers);
    if (
      isUserBannedRecord(currentUser) &&
      !isAdminIdentity({ email: currentUser.email, role: currentUser.role })
    ) {
      throw new LocalApiError(BANNED_ACCOUNT_MESSAGE, 403);
    }
    const enrolledIds = liveEnrolledIds;

    const enrolledCourses = db.courses
      .filter((c) => enrolledIds.includes(c.id))
      .map((c) => ({
        ...serializeCourseSummary(c, db),
        chaptersCount: c.chapters.length,
        lessonsCount: c.chapters.reduce((acc, ch) => acc + ch.lessons.length, 0),
      }));

    const sbOrdersRes = await fetchSupabaseOrdersByEmail(currentUser.email);
    const orders: OrderRecord[] = sbOrdersRes.ok
      ? sbOrdersRes.data.map((row) =>
          mapSupabaseOrderToOrderRecord(row, db.courses)
        )
      : db.orders
          .filter((o) => o.userId === currentUser.id)
          .sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          )
          .map((o) => ({
            ...o,
            items: o.items.map((item) => {
              const c = db.courses.find((crs) => crs.id === item.courseId);
              return {
                ...item,
                courseTitle: c?.title ?? "دوره آموزشی",
                courseSlug: c?.slug ?? "",
                courseThumbnail: c?.thumbnail ?? "",
              };
            }),
          }));

    return {
      user: toPublicUser(currentUser),
      enrolledCourses,
      orders,
    } as T;
  }

  // --- ADMIN OVERVIEW ---
  if (method === "GET" && pathname === "/api/admin/overview") {
    requireAdminUser(db, storage, headers);
    const [sbUsersRes, sbOrdersRes] = await Promise.all([
      fetchAllSupabaseUsers(),
      fetchAllSupabaseOrders(),
    ]);

    const publishedCourses = db.courses.filter((c) => c.isPublished).length;
    const pendingReviewsCount = db.reviews.filter(
      (r) => (r.status ?? "APPROVED") === "PENDING"
    ).length;
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;

    const allOrders: OrderRecord[] = sbOrdersRes.ok
      ? sbOrdersRes.data.map((row) =>
          mapSupabaseOrderToOrderRecord(row, db.courses)
        )
      : [...db.orders]
          .sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          )
          .map((o) => {
            const u = db.users.find((usr) => usr.id === o.userId);
            return {
              ...o,
              userName: u?.name ?? "کاربر",
              userEmail: u?.email ?? "",
              items: o.items.map((item) => {
                const c = db.courses.find((crs) => crs.id === item.courseId);
                return {
                  ...item,
                  courseTitle: c?.title ?? "دوره",
                  courseSlug: c?.slug ?? "",
                  courseThumbnail: c?.thumbnail ?? "",
                };
              }),
            };
          });

    const completedOrders = allOrders.filter((o) => o.status === "COMPLETED");
    const totalRevenue = completedOrders.reduce(
      (sum, o) => sum + o.finalAmount,
      0
    );
    const monthlyRevenue = completedOrders
      .filter((o) => new Date(o.createdAt).getTime() >= thirtyDaysAgo)
      .reduce((sum, o) => sum + o.finalAmount, 0);

    let totalUsers: number;
    let totalStudents: number;
    let totalInstructors: number;
    let totalEnrollments: number;
    let recentRegistrations: PublicUser[];

    if (sbUsersRes.ok) {
      const sbUsers = sbUsersRes.data;
      totalUsers = sbUsers.length;
      totalStudents = sbUsers.filter(
        (u) => normalizeRole(u.role) === "STUDENT"
      ).length;
      totalInstructors = sbUsers.filter(
        (u) => normalizeRole(u.role) === "INSTRUCTOR"
      ).length;
      totalEnrollments = sbUsers.reduce(
        (sum, u) => sum + normalizeEnrolledCourses(u.enrolled_courses).length,
        0
      );
      recentRegistrations = sbUsers
        .slice(0, 10)
        .map((u) => mapSupabaseUserToPublicUser(u));
    } else {
      totalUsers = db.users.length;
      totalStudents = db.users.filter((u) => u.role === "STUDENT").length;
      totalInstructors = db.users.filter((u) => u.role === "INSTRUCTOR").length;
      totalEnrollments = db.enrollments.length;
      recentRegistrations = [...db.users]
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        )
        .slice(0, 10)
        .map((u) => toPublicUser(u));
    }

    return {
      stats: {
        totalUsers,
        totalStudents,
        totalInstructors,
        publishedCourses,
        totalCourses: db.courses.length,
        totalOrdersCount: allOrders.length,
        completedOrdersCount: completedOrders.length,
        totalRevenue,
        monthlyRevenue,
        totalEnrollments,
        pendingReviewsCount,
      },
      recentOrders: allOrders.slice(0, 20),
      recentRegistrations,
    } as T;
  }

  // --- INSTRUCTOR SCOPED SUBMISSIONS ---
  if (method === "GET" && pathname === "/api/instructor/submissions") {
    const actor = requireAdminOrApprovedInstructor(db, storage, headers);
    await hydrateCatalogFromSupabase(db, storage);
    const isAdmin = isAdminIdentity(actor);
    const emailLower = actor.email.toLowerCase().trim();
    const list = isAdmin
      ? db.contentSubmissions
      : db.contentSubmissions.filter(
          (s) =>
            s.instructorId === actor.id ||
            (emailLower && s.instructorEmail.toLowerCase().trim() === emailLower)
        );
    return {
      submissions: [...list].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    } as T;
  }

  // --- ADMIN / APPROVED INSTRUCTOR COURSES ---
  if (method === "POST" && pathname === "/api/admin/courses") {
    const actor = requireAdminOrApprovedInstructor(db, storage, headers);
    const isSuperAdmin = isAdminIdentity(actor);
    if (!body.title?.trim() || !body.categoryId) {
      throw new LocalApiError("عنوان دوره و دسته‌بندی الزامی است.", 400);
    }
    const baseSlug = generateSlug(body.slug?.trim() || body.title);
    const uniqueSlug = db.courses.some((c) => c.slug === baseSlug)
      ? `${baseSlug}-${Math.floor(100 + Math.random() * 900)}`
      : baseSlug;

    const now = new Date().toISOString();
    const moderationStatus: ModerationStatus = isSuperAdmin
      ? normalizeModerationStatus(body.moderationStatus, "approved")
      : "pending";
    const newCourse: DbCourse = {
      id: createId("crs"),
      title: String(body.title).trim(),
      slug: uniqueSlug || createId("course"),
      shortDesc: String(body.shortDesc ?? "").trim(),
      description: String(body.description ?? "").trim(),
      thumbnail:
        String(body.thumbnail ?? "").trim() ||
        "/src/assets/images/course_nextjs_fullstack_1794952831549.jpg",
      previewVideoUrl: String(body.previewVideoUrl ?? "").trim(),
      price: Math.max(0, Number(body.price) || 0),
      discountPrice:
        body.discountPrice !== null &&
        body.discountPrice !== "" &&
        Number(body.discountPrice) >= 0
          ? Number(body.discountPrice)
          : null,
      fullAccess: isSuperAdmin ? Boolean(body.fullAccess ?? false) : false,
      instructorSharePercent:
        body.instructorSharePercent !== undefined
          ? Math.min(100, Math.max(0, Number(body.instructorSharePercent) || 70))
          : 70,
      instructorDiscountPercent:
        body.instructorDiscountPercent !== undefined
          ? Math.min(
              100,
              Math.max(0, Number(body.instructorDiscountPercent) || 0)
            )
          : 0,
      instructorId: isSuperAdmin ? (body.instructorId ?? null) : actor.id,
      instructorEmail: isSuperAdmin
        ? (body.instructorEmail ?? null)
        : actor.email.toLowerCase().trim(),
      level: body.level || "ALL_LEVELS",
      duration: String(body.duration || "۲۰ ساعت").trim(),
      prerequisites: String(
        body.prerequisites || "آشنایی مقدماتی با کامپیوتر"
      ).trim(),
      language: "فارسی",
      instructorName: String(
        body.instructorName || actor.name || "مدرس کدآکادمی"
      ).trim(),
      instructorTitle: String(
        body.instructorTitle || "مهندس ارشد نرم‌افزار"
      ).trim(),
      instructorBio: String(
        body.instructorBio ||
          "مدرس و معمار سیستم‌های نرم‌افزاری با تجربه پروژه‌های مقیاس‌پذیر."
      ).trim(),
      isPublished: isSuperAdmin ? Boolean(body.isPublished ?? true) : false,
      isFeatured: isSuperAdmin ? Boolean(body.isFeatured ?? false) : false,
      moderationStatus,
      rejectionReason: null,
      studentsCount: 0,
      rating: 5.0,
      categoryId: String(body.categoryId),
      chapters: Array.isArray(body.chapters)
        ? body.chapters.map((ch: any, cIdx: number) => ({
            id: ch.id || createId("ch"),
            title: String(ch.title || `فصل ${cIdx + 1}`).trim(),
            position: cIdx + 1,
            lessons: Array.isArray(ch.lessons)
              ? ch.lessons.map((les: any, lIdx: number) => {
                  const lessonId = les.id || createId("ls");
                  return {
                    id: lessonId,
                    title: String(les.title || `درس ${lIdx + 1}`).trim(),
                    duration: String(les.duration || "۱۵:۰۰").trim(),
                    videoUrl: String(les.videoUrl || "").trim(),
                    isFree: Boolean(les.isFree),
                    position: lIdx + 1,
                    summary: String(
                      les.summary || "آموزش عملی و بررسی کدهای استاندارد تولید."
                    ).trim(),
                    codeSnippet: String(les.codeSnippet || "").trim(),
                    attachments: Array.isArray(les.attachments)
                      ? les.attachments.map((att: any) => ({
                          id: att.id || createId("att"),
                          lessonId,
                          title: String(att.title || "فایل ضمیمه").trim(),
                          fileUrl: String(att.fileUrl || "").trim(),
                          fileType: String(att.fileType || "file"),
                          fileSize: Number(att.fileSize) || 0,
                          createdAt: att.createdAt || now,
                        }))
                      : [],
                  };
                })
              : [],
          }))
        : [],
      createdAt: now,
      updatedAt: now,
    };

    db.courses.unshift(newCourse);
    await upsertSupabaseCourse(toSupabaseCourseRow(newCourse));

    let submission: ContentSubmissionItem | null = null;
    if (!isSuperAdmin) {
      const totalLessons = newCourse.chapters.reduce(
        (sum, ch) => sum + ch.lessons.length,
        0
      );
      submission = {
        id: createId("sub"),
        type: "course_create",
        courseId: newCourse.id,
        courseTitle: newCourse.title,
        instructorId: actor.id,
        instructorName: actor.name,
        instructorEmail: actor.email,
        summary: `درخواست انتشار دوره جدید (${newCourse.chapters.length} فصل و ${totalLessons} جلسه)`,
        status: "pending",
        rejectionReason: null,
        payload: {
          price: newCourse.price,
          discountPrice: newCourse.discountPrice,
          categoryId: newCourse.categoryId,
        },
        createdAt: now,
        reviewedAt: null,
      };
      db.contentSubmissions.unshift(submission);
      await upsertSupabaseSubmission(submission);
    }

    writeLocalDb(db, storage);
    dispatchRealtimeUpdate("courses", "INSERT");
    if (!isSuperAdmin) {
      dispatchRealtimeUpdate("content_submissions", "INSERT");
    }
    return {
      course: serializeCourseSummary(newCourse, db),
      submission,
      pendingApproval: !isSuperAdmin,
    } as T;
  }

  const adminCourseDupMatch = pathname.match(
    /^\/api\/admin\/courses\/([^/]+)\/duplicate$/
  );
  if (method === "POST" && adminCourseDupMatch) {
    const actor = requireAdminOrApprovedInstructor(db, storage, headers);
    const isSuperAdmin = isAdminIdentity(actor);
    const instructorProfileId = isSuperAdmin
      ? null
      : getInstructorProfileId(db, actor);
    const id = decodeURIComponent(adminCourseDupMatch[1]);
    const existing = db.courses.find((c) => c.id === id);
    if (!existing) {
      throw new LocalApiError("دوره مورد نظر یافت نشد.", 404);
    }
    if (
      !isSuperAdmin &&
      !isCourseOwnedByInstructor(existing, {
        id: actor.id,
        email: actor.email,
        role: actor.role,
        instructorProfileId,
      })
    ) {
      throw new LocalApiError(
        "کپی دوره سایر مدرسان یا دوره‌های پلتفرم مجاز نیست.",
        403
      );
    }
    const now = new Date().toISOString();
    const copy: DbCourse = {
      ...existing,
      id: createId("crs"),
      title: `${existing.title} (کپی)`,
      slug: `${existing.slug}-copy-${Date.now().toString().slice(-4)}`,
      isPublished: false,
      isFeatured: false,
      moderationStatus: isSuperAdmin ? "approved" : "pending",
      rejectionReason: null,
      instructorId: isSuperAdmin ? existing.instructorId ?? null : actor.id,
      instructorEmail: isSuperAdmin
        ? existing.instructorEmail ?? null
        : actor.email.toLowerCase().trim(),
      studentsCount: 0,
      chapters: existing.chapters.map((ch) => ({
        ...ch,
        id: createId("ch"),
        lessons: ch.lessons.map((l) => ({ ...l, id: createId("ls") })),
      })),
      createdAt: now,
      updatedAt: now,
    };
    db.courses.unshift(copy);
    await upsertSupabaseCourse(toSupabaseCourseRow(copy));
    if (!isSuperAdmin) {
      const sub: ContentSubmissionItem = {
        id: createId("sub"),
        type: "course_create",
        courseId: copy.id,
        courseTitle: copy.title,
        instructorId: actor.id,
        instructorName: actor.name,
        instructorEmail: actor.email,
        summary: `کپی و ارسال دوره برای تأیید: ${copy.title}`,
        status: "pending",
        rejectionReason: null,
        createdAt: now,
        reviewedAt: null,
      };
      db.contentSubmissions.unshift(sub);
      await upsertSupabaseSubmission(sub);
    }
    writeLocalDb(db, storage);
    dispatchRealtimeUpdate("courses", "INSERT");
    if (!isSuperAdmin) {
      dispatchRealtimeUpdate("content_submissions", "INSERT");
    }
    return { course: serializeCourseSummary(copy, db) } as T;
  }

  const adminCourseMatch = pathname.match(/^\/api\/admin\/courses\/([^/]+)$/);
  if (adminCourseMatch) {
    const actor = requireAdminOrApprovedInstructor(db, storage, headers);
    const isSuperAdmin = isAdminIdentity(actor);
    const instructorProfileId = isSuperAdmin
      ? null
      : getInstructorProfileId(db, actor);
    const id = decodeURIComponent(adminCourseMatch[1]);

    if (method === "GET") {
      const course = db.courses.find((c) => c.id === id);
      if (!course) throw new LocalApiError("دوره یافت نشد.", 404);
      if (
        !isSuperAdmin &&
        !isCourseOwnedByInstructor(course, {
          id: actor.id,
          email: actor.email,
          role: actor.role,
          instructorProfileId,
        })
      ) {
        throw new LocalApiError(
          "دسترسی به جزئیات ویرایش دوره سایر مدرسان یا پلتفرم مجاز نیست.",
          403
        );
      }
      return { course } as T;
    }

    if (method === "PUT") {
      const idx = db.courses.findIndex((c) => c.id === id);
      if (idx === -1) throw new LocalApiError("دوره یافت نشد.", 404);
      const existing = db.courses[idx];
      if (
        !isSuperAdmin &&
        !isCourseOwnedByInstructor(existing, {
          id: actor.id,
          email: actor.email,
          role: actor.role,
          instructorProfileId,
        })
      ) {
        throw new LocalApiError(
          "ویرایش دوره سایر مدرسان یا دوره‌های پلتفرم مجاز نیست.",
          403
        );
      }

      const cleanSlug = body.slug?.trim()
        ? generateSlug(body.slug)
        : existing.slug;
      const now = new Date().toISOString();

      const nextChapters: DbChapter[] = Array.isArray(body.chapters)
        ? body.chapters.map((ch: any, cIdx: number) => ({
            id: ch.id || createId("ch"),
            title: String(ch.title || `فصل ${cIdx + 1}`).trim(),
            position: cIdx + 1,
            lessons: Array.isArray(ch.lessons)
              ? ch.lessons.map((les: any, lIdx: number) => {
                  const lessonId = les.id || createId("ls");
                  return {
                    id: lessonId,
                    title: String(les.title || `درس ${lIdx + 1}`).trim(),
                    duration: String(les.duration || "۱۵:۰۰").trim(),
                    videoUrl: String(les.videoUrl || "").trim(),
                    isFree: Boolean(les.isFree),
                    position: lIdx + 1,
                    summary: String(
                      les.summary || "آموزش عملی و بررسی کدهای استاندارد تولید."
                    ).trim(),
                    codeSnippet: String(les.codeSnippet || "").trim(),
                    attachments: Array.isArray(les.attachments)
                      ? les.attachments.map((att: any) => ({
                          id: att.id || createId("att"),
                          lessonId,
                          title: String(att.title || "فایل ضمیمه").trim(),
                          fileUrl: String(att.fileUrl || "").trim(),
                          fileType: String(att.fileType || "file"),
                          fileSize: Number(att.fileSize) || 0,
                          createdAt: att.createdAt || now,
                        }))
                      : [],
                  };
                })
              : [],
          }))
        : existing.chapters;

      const prevLessonCount = existing.chapters.reduce(
        (sum, ch) => sum + ch.lessons.length,
        0
      );
      const nextLessonCount = nextChapters.reduce(
        (sum, ch) => sum + ch.lessons.length,
        0
      );
      const chaptersChanged =
        Array.isArray(body.chapters) &&
        (nextLessonCount !== prevLessonCount ||
          JSON.stringify(nextChapters) !== JSON.stringify(existing.chapters));

      const proposedCourseData: DbCourse = {
        ...existing,
        title: body.title ? String(body.title).trim() : existing.title,
        slug: cleanSlug || existing.slug,
        shortDesc:
          body.shortDesc !== undefined
            ? String(body.shortDesc).trim()
            : existing.shortDesc,
        description:
          body.description !== undefined
            ? String(body.description).trim()
            : existing.description,
        thumbnail: body.thumbnail
          ? String(body.thumbnail).trim()
          : existing.thumbnail,
        previewVideoUrl:
          body.previewVideoUrl !== undefined
            ? String(body.previewVideoUrl).trim()
            : existing.previewVideoUrl,
        price:
          body.price !== undefined
            ? Math.max(0, Number(body.price) || 0)
            : existing.price,
        discountPrice:
          body.discountPrice !== undefined
            ? body.discountPrice !== null &&
              body.discountPrice !== "" &&
              Number(body.discountPrice) >= 0
              ? Number(body.discountPrice)
              : null
            : existing.discountPrice,
        fullAccess: isSuperAdmin
          ? body.fullAccess !== undefined
            ? Boolean(body.fullAccess)
            : existing.fullAccess
          : existing.fullAccess,
        instructorSharePercent:
          body.instructorSharePercent !== undefined
            ? Math.min(
                100,
                Math.max(0, Number(body.instructorSharePercent) || 0)
              )
            : existing.instructorSharePercent,
        instructorDiscountPercent:
          body.instructorDiscountPercent !== undefined
            ? Math.min(
                100,
                Math.max(0, Number(body.instructorDiscountPercent) || 0)
              )
            : existing.instructorDiscountPercent,
        instructorEmail:
          existing.instructorEmail ??
          (!isSuperAdmin ? actor.email.toLowerCase().trim() : null),
        level: body.level || existing.level,
        duration: body.duration ? String(body.duration).trim() : existing.duration,
        prerequisites:
          body.prerequisites !== undefined
            ? String(body.prerequisites).trim()
            : existing.prerequisites,
        instructorName: body.instructorName
          ? String(body.instructorName).trim()
          : existing.instructorName,
        instructorTitle: body.instructorTitle
          ? String(body.instructorTitle).trim()
          : existing.instructorTitle,
        categoryId: body.categoryId || existing.categoryId,
        chapters: nextChapters,
        updatedAt: now,
      };

      // Confirmed UX rule: When an instructor edits an ALREADY-PUBLISHED course,
      // keep the published version live while queueing the edits as a pending submission until Admin approves.
      if (!isSuperAdmin && isCoursePubliclyVisible(existing)) {
        const submissionType: SubmissionType = chaptersChanged
          ? "lesson_upload"
          : "course_edit";
        const submission: ContentSubmissionItem = {
          id: createId("sub"),
          type: submissionType,
          courseId: existing.id,
          courseTitle: proposedCourseData.title,
          instructorId: actor.id,
          instructorName: actor.name,
          instructorEmail: actor.email,
          summary:
            submissionType === "lesson_upload"
              ? `درخواست بروزرسانی سرفصل/ویدیو دوره منتشرشده (${nextChapters.length} فصل، ${nextLessonCount} جلسه)`
              : `درخواست ویرایش دوره منتشرشده: ${proposedCourseData.title}`,
          status: "pending",
          rejectionReason: null,
          payload: {
            price: proposedCourseData.price,
            discountPrice: proposedCourseData.discountPrice,
            chaptersCount: nextChapters.length,
            lessonsCount: nextLessonCount,
            proposedCourse: proposedCourseData,
          },
          createdAt: now,
          reviewedAt: null,
        };
        db.contentSubmissions.unshift(submission);
        await upsertSupabaseSubmission(submission);
        writeLocalDb(db, storage);
        dispatchRealtimeUpdate("content_submissions", "INSERT");
        return {
          course: serializeCourseSummary(existing, db),
          submission,
          pendingApproval: true,
          queuedEditOnPublished: true,
        } as T;
      }

      const nextModerationStatus: ModerationStatus = isSuperAdmin
        ? normalizeModerationStatus(
            body.approvalStatus ?? body.moderationStatus ?? existing.moderationStatus,
            "approved"
          )
        : "pending";

      db.courses[idx] = {
        ...proposedCourseData,
        isPublished: isSuperAdmin
          ? body.isPublished !== undefined
            ? Boolean(body.isPublished)
            : existing.isPublished
          : false,
        isFeatured: isSuperAdmin
          ? body.isFeatured !== undefined
            ? Boolean(body.isFeatured)
            : existing.isFeatured
          : false,
        moderationStatus: nextModerationStatus,
        rejectionReason: isSuperAdmin
          ? body.rejectionReason !== undefined
            ? body.rejectionReason
            : existing.rejectionReason ?? null
          : null,
      };

      await upsertSupabaseCourse(toSupabaseCourseRow(db.courses[idx]));

      let submission: ContentSubmissionItem | null = null;
      if (!isSuperAdmin) {
        const submissionType: SubmissionType = chaptersChanged
          ? "lesson_upload"
          : "course_edit";
        submission = {
          id: createId("sub"),
          type: submissionType,
          courseId: db.courses[idx].id,
          courseTitle: db.courses[idx].title,
          instructorId: actor.id,
          instructorName: actor.name,
          instructorEmail: actor.email,
          summary:
            submissionType === "lesson_upload"
              ? `آپلود/بروزرسانی ویدیو و سرفصل‌های دوره (${nextChapters.length} فصل، ${nextLessonCount} جلسه)`
              : `ویرایش مشخصات یا قیمت‌گذاری دوره: ${db.courses[idx].title}`,
          status: "pending",
          rejectionReason: null,
          payload: {
            price: db.courses[idx].price,
            discountPrice: db.courses[idx].discountPrice,
            chaptersCount: nextChapters.length,
            lessonsCount: nextLessonCount,
          },
          createdAt: now,
          reviewedAt: null,
        };
        db.contentSubmissions.unshift(submission);
        await upsertSupabaseSubmission(submission);
      }

      writeLocalDb(db, storage);
      dispatchRealtimeUpdate("courses", "UPDATE");
      if (!isSuperAdmin) {
        dispatchRealtimeUpdate("content_submissions", "INSERT");
      }
      return {
        course: serializeCourseSummary(db.courses[idx], db),
        submission,
        pendingApproval: !isSuperAdmin,
      } as T;
    }

    if (method === "DELETE") {
      const target = db.courses.find((c) => c.id === id);
      if (
        !isSuperAdmin &&
        (!target ||
          !isCourseOwnedByInstructor(target, {
            id: actor.id,
            email: actor.email,
            role: actor.role,
            instructorProfileId,
          }))
      ) {
        throw new LocalApiError(
          "حذف دوره سایر مدرسان یا دوره‌های پلتفرم مجاز نیست.",
          403
        );
      }
      await deleteSupabaseCourse(id);
      recordDeletedCourseId(id, storage);
      db.courses = db.courses.filter((c) => c.id !== id);
      db.enrollments = db.enrollments.filter((e) => e.courseId !== id);
      db.reviews = db.reviews.filter((r) => r.courseId !== id);
      db.contentSubmissions = db.contentSubmissions.filter(
        (s) => s.courseId !== id
      );
      const cachedSession = readCachedSessionUser(storage);
      if (cachedSession && cachedSession.enrolledCourseIds.includes(id)) {
        writeCachedSessionUser(
          storage,
          {
            id: cachedSession.id,
            name: cachedSession.name,
            email: cachedSession.email,
            role: cachedSession.role,
            phone: null,
            bio: null,
            createdAt: cachedSession.createdAt,
          },
          cachedSession.enrolledCourseIds.filter((cid) => cid !== id)
        );
      }
      writeLocalDb(db, storage);
      await pruneDeletedCourseFromLocalLearningPaths({
        id,
        slug: target?.slug ?? null,
      });
      dispatchRealtimeUpdate("courses", "DELETE", {
        oldRecord: { id, slug: target?.slug ?? null },
      });
      dispatchRealtimeUpdate("content_submissions", "DELETE");
      return { ok: true, deletedId: id, deletedSlug: target?.slug ?? null } as T;
    }
  }

  // --- ADMIN CATEGORIES ---
  if (method === "POST" && pathname === "/api/admin/categories") {
    requireAdminUser(db, storage, headers);
    const { name, slug, icon, description } = body;
    if (!name?.trim()) {
      throw new LocalApiError("نام دسته‌بندی الزامی است.", 400);
    }
    const cleanSlug = generateSlug(slug?.trim() || name) || createId("cat");
    if (db.categories.some((c) => c.slug === cleanSlug)) {
      throw new LocalApiError("اسلاگ این دسته‌بندی تکراری است.", 409);
    }
    const cat: CategoryItem = {
      id: createId("cat"),
      name: String(name).trim(),
      slug: cleanSlug,
      icon: String(icon || "Code2"),
      description: description ? String(description).trim() : null,
    };
    db.categories.push(cat);
    await upsertSupabaseCategory(cat);
    writeLocalDb(db, storage);
    dispatchRealtimeUpdate("categories", "INSERT");
    return { category: cat } as T;
  }

  const adminCatMatch = pathname.match(/^\/api\/admin\/categories\/([^/]+)$/);
  if (adminCatMatch) {
    requireAdminUser(db, storage, headers);
    const id = decodeURIComponent(adminCatMatch[1]);
    if (method === "PUT") {
      const { name, slug, icon, description } = body;
      const idx = db.categories.findIndex((c) => c.id === id);
      if (idx === -1) throw new LocalApiError("دسته‌بندی یافت نشد.", 404);
      db.categories[idx] = {
        ...db.categories[idx],
        name: name ? String(name).trim() : db.categories[idx].name,
        slug: slug ? generateSlug(slug) : db.categories[idx].slug,
        icon: icon ? String(icon) : db.categories[idx].icon,
        description:
          description !== undefined
            ? String(description).trim()
            : db.categories[idx].description,
      };
      await upsertSupabaseCategory(db.categories[idx]);
      writeLocalDb(db, storage);
      dispatchRealtimeUpdate("categories", "UPDATE");
      return { category: db.categories[idx] } as T;
    }
    if (method === "DELETE") {
      await deleteSupabaseCategory(id);
      db.categories = db.categories.filter((c) => c.id !== id);
      writeLocalDb(db, storage);
      dispatchRealtimeUpdate("categories", "DELETE");
      return { ok: true } as T;
    }
  }

  // --- ADMIN COUPONS ---
  if (method === "GET" && pathname === "/api/admin/coupons") {
    requireAdminUser(db, storage, headers);
    await hydrateCatalogFromSupabase(db, storage);
    return { coupons: db.discountCodes } as T;
  }

  if (method === "POST" && pathname === "/api/admin/coupons") {
    requireAdminUser(db, storage, headers);
    const { code, type, value, maxUses, expiresAt } = body;
    const cleanCode = String(code ?? "").trim().toUpperCase();
    if (!cleanCode || Number(value) <= 0) {
      throw new LocalApiError("کد تخفیف و مقدار معتبر الزامی است.", 400);
    }
    if (db.discountCodes.some((d) => d.code === cleanCode)) {
      throw new LocalApiError("این کد تخفیف قبلاً ثبت شده است.", 409);
    }
    const coupon: DiscountCodeItem = {
      id: createId("cpn"),
      code: cleanCode,
      type: type === "FIXED" ? "FIXED" : "PERCENTAGE",
      value: Number(value),
      maxUses: Math.max(1, Number(maxUses) || 100),
      usedCount: 0,
      expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    db.discountCodes.unshift(coupon);
    await upsertSupabaseDiscountCode(coupon);
    writeLocalDb(db, storage);
    dispatchRealtimeUpdate("discount_codes", "INSERT");
    dispatchRealtimeUpdate("promo_codes", "INSERT");
    return { coupon } as T;
  }

  const adminCouponMatch = pathname.match(/^\/api\/admin\/coupons\/([^/]+)$/);
  if (adminCouponMatch) {
    requireAdminUser(db, storage, headers);
    const id = decodeURIComponent(adminCouponMatch[1]);
    if (method === "PATCH") {
      const idx = db.discountCodes.findIndex((d) => d.id === id);
      if (idx === -1) throw new LocalApiError("کد تخفیف یافت نشد.", 404);
      db.discountCodes[idx].isActive = Boolean(body?.isActive);
      await upsertSupabaseDiscountCode(db.discountCodes[idx]);
      writeLocalDb(db, storage);
      dispatchRealtimeUpdate("discount_codes", "UPDATE");
      dispatchRealtimeUpdate("promo_codes", "UPDATE");
      return { coupon: db.discountCodes[idx] } as T;
    }
    if (method === "DELETE") {
      await deleteSupabaseDiscountCode(id);
      db.discountCodes = db.discountCodes.filter((d) => d.id !== id);
      writeLocalDb(db, storage);
      dispatchRealtimeUpdate("discount_codes", "DELETE");
      dispatchRealtimeUpdate("promo_codes", "DELETE");
      return { ok: true } as T;
    }
  }

  // --- ADMIN USERS & ENROLLMENTS ---
  if (method === "GET" && pathname === "/api/admin/users") {
    requireAdminUser(db, storage, headers);
    const [sbUsersRes, sbOrdersRes] = await Promise.all([
      fetchAllSupabaseUsers(),
      fetchAllSupabaseOrders(),
    ]);

    if (sbUsersRes.ok) {
      const sbOrders = sbOrdersRes.ok ? sbOrdersRes.data : [];
      const users = sbUsersRes.data.map((u) => {
        const pub = mapSupabaseUserToPublicUser(u);
        const emailLower = pub.email.toLowerCase();
        const enrolledCourseIds = normalizeEnrolledCourses(u.enrolled_courses);
        const ordersCount = sbOrders.filter(
          (o) => String(o.user_email || "").toLowerCase().trim() === emailLower
        ).length;
        return {
          ...pub,
          enrolledCourseIds,
          ordersCount,
        };
      });
      return { users } as T;
    }

    const users = db.users.map((u) => ({
      ...toPublicUser(u),
      enrolledCourseIds: db.enrollments
        .filter((e) => e.userId === u.id)
        .map((e) => e.courseId),
      ordersCount: db.orders.filter((o) => o.userId === u.id).length,
    }));
    return { users } as T;
  }

  const adminUserRoleMatch = pathname.match(
    /^\/api\/admin\/users\/([^/]+)\/role$/
  );
  if (method === "PATCH" && adminUserRoleMatch) {
    requireAdminUser(db, storage, headers);
    const id = decodeURIComponent(adminUserRoleMatch[1]);
    if (body?.role === "ADMIN") {
      throw new LocalApiError(
        "دسترسی مدیر فقط برای ایمیل اختصاصی مدیر مجاز است.",
        403
      );
    }
    const nextRole: UserRole =
      body?.role === "INSTRUCTOR" ? "INSTRUCTOR" : "STUDENT";

    const sbUserRes = await fetchSupabaseUserById(id);
    if (sbUserRes.ok && sbUserRes.data) {
      if (sbUserRes.data.email.toLowerCase() === ADMIN_EMAIL) {
        throw new LocalApiError("نقش مدیر اصلی سیستم قابل تغییر نیست.", 403);
      }
      const updated = await updateSupabaseUserById(id, { role: nextRole });
      const idx = db.users.findIndex((u) => u.id === id);
      if (idx !== -1) {
        db.users[idx].role = nextRole;
        writeLocalDb(db, storage);
      }
      return {
        user: mapSupabaseUserToPublicUser(
          updated.ok && updated.data
            ? updated.data
            : { ...sbUserRes.data, role: nextRole }
        ),
      } as T;
    }

    const idx = db.users.findIndex((u) => u.id === id);
    if (idx === -1) throw new LocalApiError("کاربر یافت نشد.", 404);
    if (db.users[idx].email.toLowerCase() === ADMIN_EMAIL) {
      throw new LocalApiError("نقش مدیر اصلی سیستم قابل تغییر نیست.", 403);
    }
    db.users[idx].role = nextRole;
    writeLocalDb(db, storage);
    return { user: toPublicUser(db.users[idx]) } as T;
  }

  if (method === "POST" && pathname === "/api/admin/enrollments") {
    requireAdminUser(db, storage, headers);
    const { userId, courseId } = body;
    const crsIdx = db.courses.findIndex((c) => c.id === courseId);
    if (crsIdx === -1) throw new LocalApiError("دوره یافت نشد.", 404);

    const sbUserRes = await fetchSupabaseUserById(String(userId));
    if (sbUserRes.ok && sbUserRes.data) {
      const existingCourses = normalizeEnrolledCourses(
        sbUserRes.data.enrolled_courses
      );
      if (existingCourses.includes(String(courseId))) {
        throw new LocalApiError("این دانشجو قبلاً در این دوره ثبت‌نام شده است.", 409);
      }
      const merged = mergeEnrolledCourses(existingCourses, [String(courseId)]);
      await updateSupabaseUserById(sbUserRes.data.id, {
        enrolled_courses: merged,
      });
    } else {
      const exists = db.enrollments.some(
        (e) => e.userId === userId && e.courseId === courseId
      );
      if (exists) {
        throw new LocalApiError("این دانشجو قبلاً در این دوره ثبت‌نام شده است.", 409);
      }
    }

    if (
      !db.enrollments.some(
        (e) => e.userId === String(userId) && e.courseId === String(courseId)
      )
    ) {
      db.enrollments.push({
        id: createId("enr"),
        userId: String(userId),
        courseId: String(courseId),
        createdAt: new Date().toISOString(),
      });
    }
    db.courses[crsIdx].studentsCount += 1;
    writeLocalDb(db, storage);
    return { ok: true } as T;
  }

  // --- ADMIN ORDERS, REVIEWS, USER STATUS & UPLOADS ---
  if (method === "GET" && pathname === "/api/admin/orders") {
    requireAdminUser(db, storage, headers);
    const sbOrdersRes = await fetchAllSupabaseOrders();
    if (sbOrdersRes.ok) {
      const orders: OrderRecord[] = sbOrdersRes.data.map((row) =>
        mapSupabaseOrderToOrderRecord(row, db.courses)
      );
      return { orders } as T;
    }

    const orders: OrderRecord[] = [...db.orders]
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
      .map((o) => {
        const u = db.users.find((usr) => usr.id === o.userId);
        return {
          ...o,
          userName: u?.name ?? "کاربر",
          userEmail: u?.email ?? "",
          items: o.items.map((item) => {
            const c = db.courses.find((crs) => crs.id === item.courseId);
            return {
              ...item,
              courseTitle: c?.title ?? "دوره آموزشی",
              courseSlug: c?.slug ?? "",
              courseThumbnail: c?.thumbnail ?? "",
            };
          }),
        };
      });
    return { orders } as T;
  }

  const adminOrderStatusMatch = pathname.match(
    /^\/api\/admin\/orders\/([^/]+)\/status$/
  );
  if (method === "PATCH" && adminOrderStatusMatch) {
    requireAdminUser(db, storage, headers);
    const id = decodeURIComponent(adminOrderStatusMatch[1]);
    const nextStatus = (body?.status || "COMPLETED") as OrderStatus;
    const sbUpdated = await updateSupabaseOrderStatus(id, nextStatus);
    const idx = db.orders.findIndex((o) => o.id === id);
    if (idx !== -1) {
      db.orders[idx].status = nextStatus;
      writeLocalDb(db, storage);
    }
    if (sbUpdated.ok && sbUpdated.data) {
      return {
        order: mapSupabaseOrderToOrderRecord(sbUpdated.data, db.courses),
      } as T;
    }
    if (idx === -1) throw new LocalApiError("سفارش یافت نشد.", 404);
    return { order: db.orders[idx] } as T;
  }

  if (method === "GET" && pathname === "/api/admin/reviews") {
    requireAdminUser(db, storage, headers);
    const sbCourseRev = await fetchAllSupabaseCourseReviews();
    if (sbCourseRev.ok && sbCourseRev.data.length > 0) {
      for (const remoteRev of sbCourseRev.data) {
        const idx = db.reviews.findIndex((r) => r.id === remoteRev.id);
        if (idx !== -1) {
          db.reviews[idx] = { ...db.reviews[idx], ...remoteRev };
        } else {
          db.reviews.unshift(remoteRev);
        }
      }
      writeLocalDb(db, storage);
    } else {
      const sbRevRes = await fetchAllSupabaseReviews();
      if (sbRevRes.ok && sbRevRes.data.length > 0) {
        const reviews = sbRevRes.data.map((r) => {
          const c = db.courses.find((crs) => crs.id === r.course_id);
          return {
            id: String(r.id),
            courseId: String(r.course_id),
            userId: String(r.user_id),
            userName: String(r.user_name || "دانشجو"),
            authorRole: normalizeRole(r.author_role),
            rating: Number(r.rating) || 5,
            comment: String(r.comment || ""),
            status: normalizeReviewStatus(r.status),
            courseTitle: c?.title ?? "دوره",
            createdAt: r.created_at || new Date().toISOString(),
          };
        });
        return { reviews } as T;
      }
    }

    const reviews = [...db.reviews]
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
      .map((r) => {
        const u = db.users.find((usr) => usr.id === r.userId);
        const c = db.courses.find((crs) => crs.id === r.courseId);
        return {
          ...r,
          status: normalizeReviewStatus(r.status),
          userName: r.userName ?? u?.name ?? "دانشجو",
          authorRole: r.authorRole ?? u?.role ?? "STUDENT",
          courseTitle: c?.title ?? "دوره",
        };
      });
    return { reviews } as T;
  }

  const adminReviewModMatch = pathname.match(
    /^\/api\/admin\/reviews\/([^/]+)\/moderate$/
  );
  if (method === "PATCH" && adminReviewModMatch) {
    requireAdminUser(db, storage, headers);
    const id = decodeURIComponent(adminReviewModMatch[1]);
    const nextStatus = normalizeReviewStatus(body?.status ?? "APPROVED");
    await updateSupabaseCourseReviewStatus(id, nextStatus);
    await updateSupabaseReviewStatus(id, nextStatus);
    const idx = db.reviews.findIndex((r) => r.id === id);
    if (idx !== -1) {
      db.reviews[idx].status = nextStatus;
      const cIdx = db.courses.findIndex((c) => c.id === db.reviews[idx].courseId);
      if (cIdx !== -1) {
        const stats = computeCourseRatingStats(db.reviews, db.courses[cIdx].id);
        db.courses[cIdx].rating = stats.averageRating ?? 0;
      }
      writeLocalDb(db, storage);
      dispatchRealtimeUpdate("course_reviews", "UPDATE");
      return { review: db.reviews[idx] } as T;
    }
    dispatchRealtimeUpdate("course_reviews", "UPDATE");
    return { review: { id, status: nextStatus } } as T;
  }

  const deleteReviewMatch = pathname.match(/^\/api\/reviews\/([^/]+)$/);
  if (method === "DELETE" && deleteReviewMatch) {
    requireUser(db, storage, headers);
    const id = decodeURIComponent(deleteReviewMatch[1]);
    await deleteSupabaseCourseReview(id);
    await deleteSupabaseReview(id);
    const target = db.reviews.find((r) => r.id === id);
    db.reviews = db.reviews.filter((r) => r.id !== id);
    if (target) {
      const cIdx = db.courses.findIndex((c) => c.id === target.courseId);
      if (cIdx !== -1) {
        const stats = computeCourseRatingStats(db.reviews, db.courses[cIdx].id);
        db.courses[cIdx].rating = stats.averageRating ?? 0;
      }
    }
    writeLocalDb(db, storage);
    dispatchRealtimeUpdate("course_reviews", "DELETE");
    return { ok: true } as T;
  }

  // --- ADMIN INSTRUCTOR APPLICATIONS & CONTENT MODERATION ---
  if (method === "GET" && pathname === "/api/admin/instructors") {
    requireAdminUser(db, storage, headers);
    const sbInst = await fetchAllSupabaseInstructors();
    if (sbInst.ok && sbInst.data.length > 0) {
      const merged: InstructorApplication[] = sbInst.data.map((row) => ({
        id: String(row.id),
        userId: String(row.user_id),
        name: String(row.name),
        email: String(row.email),
        phone: row.phone ?? null,
        specialty: String(row.specialty || "برنامه‌نویسی"),
        bio: String(row.bio || ""),
        status: (row.status === "approved" || row.status === "rejected"
          ? row.status
          : "pending") as InstructorStatus,
        rejectionReason: row.rejection_reason ?? null,
        createdAt: row.created_at || new Date().toISOString(),
      }));
      return { instructors: merged } as T;
    }
    return { instructors: db.instructors } as T;
  }

  const adminInstructorStatusMatch = pathname.match(
    /^\/api\/admin\/instructors\/([^/]+)\/status$/
  );
  if (method === "PATCH" && adminInstructorStatusMatch) {
    requireAdminUser(db, storage, headers);
    const id = decodeURIComponent(adminInstructorStatusMatch[1]);
    const nextStatus: InstructorStatus =
      body?.status === "approved"
        ? "approved"
        : body?.status === "rejected"
          ? "rejected"
          : "pending";
    const rejectionReason =
      nextStatus === "rejected"
        ? String(body?.rejectionReason ?? "").trim() || null
        : null;

    const idx = db.instructors.findIndex((i) => i.id === id);
    let targetEmail = String(body?.email || "").toLowerCase().trim();
    let targetUserId = String(body?.userId || "").trim();

    if (idx !== -1) {
      db.instructors[idx].status = nextStatus;
      db.instructors[idx].rejectionReason = rejectionReason;
      targetEmail = targetEmail || db.instructors[idx].email.toLowerCase();
      targetUserId = targetUserId || db.instructors[idx].userId;
    }

    // Simultaneously update BOTH `instructors` (status) AND `users` (role + instructor_status) in Supabase
    const dualSync = await approveOrUpdateInstructorInSupabase({
      instructorId: id,
      userId: targetUserId || null,
      email: targetEmail || null,
      status: nextStatus,
      rejectionReason,
    });

    targetEmail =
      targetEmail ||
      String(dualSync.instructor?.email || dualSync.user?.email || "")
        .toLowerCase()
        .trim();
    targetUserId =
      targetUserId ||
      String(dualSync.instructor?.user_id || dualSync.user?.id || "").trim();

    const nextRole: UserRole =
      nextStatus === "approved" ? "INSTRUCTOR" : "STUDENT";
    const uIdx = db.users.findIndex(
      (u) =>
        (targetUserId && u.id === targetUserId) ||
        (targetEmail && u.email.toLowerCase() === targetEmail)
    );
    if (uIdx !== -1 && db.users[uIdx].email.toLowerCase() !== ADMIN_EMAIL) {
      db.users[uIdx].role = nextRole;
      db.users[uIdx].instructorStatus = nextStatus;
    }
    writeLocalDb(db, storage);
    dispatchRealtimeUpdate("instructors", "UPDATE", {
      newRecord: {
        id,
        user_id: targetUserId,
        email: targetEmail,
        status: nextStatus,
      },
    });
    dispatchRealtimeUpdate("users", "UPDATE", {
      newRecord: {
        id: targetUserId,
        email: targetEmail,
        role: nextRole,
        instructor_status: nextStatus,
      },
    });
    return {
      instructor:
        idx !== -1
          ? db.instructors[idx]
          : {
              id,
              userId: targetUserId,
              email: targetEmail,
              status: nextStatus,
              rejectionReason,
            },
    } as T;
  }

  if (method === "GET" && pathname === "/api/admin/moderation") {
    requireAdminUser(db, storage, headers);
    await hydrateCatalogFromSupabase(db, storage);
    const sbInst = await fetchAllSupabaseInstructors();
    const instructors: InstructorApplication[] =
      sbInst.ok && sbInst.data.length > 0
        ? sbInst.data.map((row) => ({
            id: String(row.id),
            userId: String(row.user_id),
            name: String(row.name),
            email: String(row.email),
            phone: row.phone ?? null,
            specialty: String(row.specialty || "برنامه‌نویسی"),
            bio: String(row.bio || ""),
            status: (row.status === "approved" || row.status === "rejected"
              ? row.status
              : "pending") as InstructorStatus,
            rejectionReason: row.rejection_reason ?? null,
            createdAt: row.created_at || new Date().toISOString(),
          }))
        : db.instructors;

    const submissions = [...db.contentSubmissions].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    const pendingCourses = db.courses
      .filter(
        (c) => normalizeModerationStatus(c.moderationStatus, "approved") === "pending"
      )
      .map((c) => serializeCourseSummary(c, db));

    const pendingInstructors = instructors.filter(
      (i) => i.status === "pending"
    ).length;
    const pendingSubmissions = submissions.filter(
      (s) => s.status === "pending"
    ).length;
    const orphanPendingCourses = pendingCourses.filter(
      (pc) =>
        !submissions.some(
          (s) => s.courseId === pc.id && s.status === "pending"
        )
    ).length;
    const pendingContent = pendingSubmissions + orphanPendingCourses;

    return {
      submissions,
      pendingCourses,
      instructors,
      counts: {
        pendingInstructors,
        pendingContent,
        totalPending: pendingInstructors + pendingContent,
      },
    } as T;
  }

  const adminModerationMatch = pathname.match(/^\/api\/admin\/moderation\/([^/]+)$/);
  if (method === "PATCH" && adminModerationMatch) {
    requireAdminUser(db, storage, headers);
    const id = decodeURIComponent(adminModerationMatch[1]);
    const nextStatus: ModerationStatus =
      body?.status === "approved"
        ? "approved"
        : body?.status === "rejected"
          ? "rejected"
          : "pending";
    const rejectionReason =
      nextStatus === "rejected"
        ? String(body?.rejectionReason ?? "").trim() ||
          "محتوا نیاز به بازبینی و اصلاح پیش از انتشار دارد."
        : null;
    const now = new Date().toISOString();

    const subIdx = db.contentSubmissions.findIndex((s) => s.id === id);
    let targetCourseId =
      subIdx !== -1 ? db.contentSubmissions[subIdx].courseId : id;
    let updatedSubmission: ContentSubmissionItem | null = null;

    if (subIdx !== -1) {
      db.contentSubmissions[subIdx] = {
        ...db.contentSubmissions[subIdx],
        status: nextStatus,
        rejectionReason,
        reviewedAt: now,
      };
      updatedSubmission = db.contentSubmissions[subIdx];
      await upsertSupabaseSubmission(updatedSubmission);
    }

    const courseIdx = db.courses.findIndex((c) => c.id === targetCourseId);
    let updatedCourse: CourseSummary | null = null;
    if (courseIdx !== -1) {
      const proposed =
        nextStatus === "approved" &&
        updatedSubmission?.payload &&
        typeof updatedSubmission.payload === "object" &&
        "proposedCourse" in updatedSubmission.payload &&
        updatedSubmission.payload.proposedCourse &&
        typeof updatedSubmission.payload.proposedCourse === "object"
          ? (updatedSubmission.payload.proposedCourse as Partial<DbCourse>)
          : null;

      // If rejecting a queued edit on an already-published course, keep the published course live
      const isRejectingQueuedEditOnPublished =
        nextStatus === "rejected" &&
        Boolean(
          updatedSubmission?.payload &&
            typeof updatedSubmission.payload === "object" &&
            "proposedCourse" in updatedSubmission.payload
        ) &&
        isCoursePubliclyVisible(db.courses[courseIdx]);

      if (!isRejectingQueuedEditOnPublished) {
        db.courses[courseIdx] = {
          ...db.courses[courseIdx],
          ...(proposed
            ? {
                title: proposed.title ?? db.courses[courseIdx].title,
                slug: proposed.slug ?? db.courses[courseIdx].slug,
                shortDesc:
                  proposed.shortDesc ?? db.courses[courseIdx].shortDesc,
                description:
                  proposed.description ?? db.courses[courseIdx].description,
                thumbnail:
                  proposed.thumbnail ?? db.courses[courseIdx].thumbnail,
                previewVideoUrl:
                  proposed.previewVideoUrl ??
                  db.courses[courseIdx].previewVideoUrl,
                price: proposed.price ?? db.courses[courseIdx].price,
                discountPrice:
                  proposed.discountPrice !== undefined
                    ? proposed.discountPrice
                    : db.courses[courseIdx].discountPrice,
                level: proposed.level ?? db.courses[courseIdx].level,
                duration: proposed.duration ?? db.courses[courseIdx].duration,
                prerequisites:
                  proposed.prerequisites ??
                  db.courses[courseIdx].prerequisites,
                instructorName:
                  proposed.instructorName ??
                  db.courses[courseIdx].instructorName,
                instructorTitle:
                  proposed.instructorTitle ??
                  db.courses[courseIdx].instructorTitle,
                categoryId:
                  proposed.categoryId ?? db.courses[courseIdx].categoryId,
                chapters: Array.isArray(proposed.chapters)
                  ? proposed.chapters
                  : db.courses[courseIdx].chapters,
              }
            : {}),
          moderationStatus: nextStatus,
          rejectionReason,
          isPublished: nextStatus === "approved",
          updatedAt: now,
        };
        await upsertSupabaseCourse(toSupabaseCourseRow(db.courses[courseIdx]));
      }
      updatedCourse = serializeCourseSummary(db.courses[courseIdx], db);

      // Also sync any other pending submissions for the same course
      for (let i = 0; i < db.contentSubmissions.length; i += 1) {
        if (
          db.contentSubmissions[i].courseId === targetCourseId &&
          db.contentSubmissions[i].status === "pending" &&
          i !== subIdx
        ) {
          db.contentSubmissions[i] = {
            ...db.contentSubmissions[i],
            status: nextStatus,
            rejectionReason,
            reviewedAt: now,
          };
          await upsertSupabaseSubmission(db.contentSubmissions[i]);
        }
      }
    }

    if (subIdx === -1 && courseIdx === -1) {
      throw new LocalApiError("درخواست بررسی محتوا یافت نشد.", 404);
    }

    writeLocalDb(db, storage);
    dispatchRealtimeUpdate("courses", "UPDATE");
    dispatchRealtimeUpdate("content_submissions", "UPDATE");
    return {
      submission: updatedSubmission,
      course: updatedCourse,
    } as T;
  }

  // --- PROGRAMMING NEWS (PUBLIC & ADMIN) ---
  if (method === "GET" && pathname === "/api/news") {
    const sbNews = await fetchAllSupabaseNews();
    if (sbNews.ok && sbNews.data.length > 0) {
      const published: NewsArticle[] = sbNews.data
        .filter((n) => n.is_published)
        .map((n) => ({
          id: String(n.id),
          title: String(n.title),
          slug: String(n.slug),
          summary: String(n.summary),
          content: String(n.content),
          category: String(n.category || "تکنولوژی"),
          imageUrl:
            String(n.image_url || "") ||
            "/src/assets/images/course_nextjs_fullstack_1794952831549.jpg",
          authorName: String(n.author_name || "تحریریه کدآکادمی"),
          isPublished: Boolean(n.is_published),
          createdAt: n.created_at || new Date().toISOString(),
        }));
      return { news: published } as T;
    }
    return {
      news: db.news
        .filter((n) => n.isPublished)
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        ),
    } as T;
  }

  if (method === "GET" && pathname === "/api/admin/news") {
    requireAdminUser(db, storage, headers);
    const sbNews = await fetchAllSupabaseNews();
    if (sbNews.ok && sbNews.data.length > 0) {
      const allNews: NewsArticle[] = sbNews.data.map((n) => ({
        id: String(n.id),
        title: String(n.title),
        slug: String(n.slug),
        summary: String(n.summary),
        content: String(n.content),
        category: String(n.category || "تکنولوژی"),
        imageUrl:
          String(n.image_url || "") ||
          "/src/assets/images/course_nextjs_fullstack_1794952831549.jpg",
        authorName: String(n.author_name || "تحریریه کدآکادمی"),
        isPublished: Boolean(n.is_published),
        createdAt: n.created_at || new Date().toISOString(),
      }));
      return { news: allNews } as T;
    }
    return {
      news: [...db.news].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    } as T;
  }

  if (method === "POST" && pathname === "/api/admin/news") {
    const admin = requireAdminUser(db, storage, headers);
    if (!body?.title?.trim() || !body?.summary?.trim()) {
      throw new LocalApiError("عنوان و خلاصه خبر الزامی است.", 400);
    }
    const createdAt = new Date().toISOString();
    const id = generateUuid();
    const article: NewsArticle = {
      id,
      title: String(body.title).trim(),
      slug: generateSlug(body.slug?.trim() || body.title) || createId("news"),
      summary: String(body.summary).trim(),
      content: String(body.content || body.summary).trim(),
      category: String(body.category || "برنامه‌نویسی").trim(),
      imageUrl:
        String(body.imageUrl || "").trim() ||
        "/src/assets/images/course_ai_llm_1794952832798.jpg",
      authorName: String(body.authorName || admin.name || "مدیریت").trim(),
      isPublished: Boolean(body.isPublished ?? true),
      createdAt,
    };

    await insertSupabaseNews({
      id: article.id,
      title: article.title,
      slug: article.slug,
      summary: article.summary,
      content: article.content,
      category: article.category,
      image_url: article.imageUrl,
      author_name: article.authorName,
      is_published: article.isPublished,
      created_at: createdAt,
    });

    db.news.unshift(article);
    writeLocalDb(db, storage);
    dispatchRealtimeUpdate("news", "INSERT");
    return { article } as T;
  }

  const adminNewsMatch = pathname.match(/^\/api\/admin\/news\/([^/]+)$/);
  if (adminNewsMatch) {
    requireAdminUser(db, storage, headers);
    const id = decodeURIComponent(adminNewsMatch[1]);
    if (method === "PUT") {
      const idx = db.news.findIndex((n) => n.id === id);
      const existing = idx !== -1 ? db.news[idx] : null;
      const updated: NewsArticle = {
        id,
        title: body.title ? String(body.title).trim() : existing?.title || "",
        slug:
          body.slug
            ? generateSlug(body.slug)
            : existing?.slug || createId("news"),
        summary:
          body.summary !== undefined
            ? String(body.summary).trim()
            : existing?.summary || "",
        content:
          body.content !== undefined
            ? String(body.content).trim()
            : existing?.content || "",
        category:
          body.category !== undefined
            ? String(body.category).trim()
            : existing?.category || "برنامه‌نویسی",
        imageUrl:
          body.imageUrl !== undefined
            ? String(body.imageUrl).trim()
            : existing?.imageUrl || "",
        authorName:
          body.authorName !== undefined
            ? String(body.authorName).trim()
            : existing?.authorName || "مدیریت",
        isPublished:
          body.isPublished !== undefined
            ? Boolean(body.isPublished)
            : existing?.isPublished ?? true,
        createdAt: existing?.createdAt || new Date().toISOString(),
      };
      await updateSupabaseNews(id, {
        title: updated.title,
        slug: updated.slug,
        summary: updated.summary,
        content: updated.content,
        category: updated.category,
        image_url: updated.imageUrl,
        author_name: updated.authorName,
        is_published: updated.isPublished,
      });
      if (idx !== -1) {
        db.news[idx] = updated;
        writeLocalDb(db, storage);
      }
      dispatchRealtimeUpdate("news", "UPDATE");
      return { article: updated } as T;
    }
    if (method === "DELETE") {
      await deleteSupabaseNews(id);
      db.news = db.news.filter((n) => n.id !== id);
      writeLocalDb(db, storage);
      dispatchRealtimeUpdate("news", "DELETE");
      return { ok: true } as T;
    }
  }

  const adminUserStatusMatch = pathname.match(
    /^\/api\/admin\/users\/([^/]+)\/(status|ban)$/
  );
  if (method === "PATCH" && adminUserStatusMatch) {
    requireAdminUser(db, storage, headers);
    const id = decodeURIComponent(adminUserStatusMatch[1]);
    const nextBanned =
      body?.isBanned !== undefined
        ? Boolean(body.isBanned)
        : body?.isActive !== undefined
          ? !Boolean(body.isActive)
          : true;
    const nextActive = !nextBanned;

    const sbUserRes = await fetchSupabaseUserById(id);
    const localIdx = db.users.findIndex(
      (u) =>
        u.id === id ||
        (sbUserRes.ok &&
          sbUserRes.data?.email &&
          u.email.toLowerCase() === sbUserRes.data.email.toLowerCase())
    );
    const targetEmail = String(
      (sbUserRes.ok && sbUserRes.data?.email) ||
        (localIdx !== -1 ? db.users[localIdx].email : body?.email || "")
    )
      .toLowerCase()
      .trim();
    const targetRole =
      (sbUserRes.ok && sbUserRes.data
        ? normalizeRole(sbUserRes.data.role)
        : localIdx !== -1
          ? db.users[localIdx].role
          : "STUDENT") as UserRole;

    if (!sbUserRes.ok && localIdx === -1 && !targetEmail) {
      throw new LocalApiError("کاربر یافت نشد.", 404);
    }
    if (isAdminIdentity({ email: targetEmail, role: targetRole })) {
      throw new LocalApiError("مسدودسازی حساب مدیر سیستم مجاز نیست.", 403);
    }

    const sbById = await updateSupabaseUserById(id, {
      is_banned: nextBanned,
      is_active: nextActive,
    });
    if (!sbById.ok && targetEmail) {
      await updateSupabaseUserByEmail(targetEmail, {
        is_banned: nextBanned,
        is_active: nextActive,
      });
    }

    let returnedUser: PublicUser;
    if (localIdx !== -1) {
      db.users[localIdx].isBanned = nextBanned;
      db.users[localIdx].isActive = nextActive;
      returnedUser = toPublicUser(db.users[localIdx]);
    } else if (sbUserRes.ok && sbUserRes.data) {
      returnedUser = mapSupabaseUserToPublicUser({
        ...sbUserRes.data,
        is_banned: nextBanned,
        is_active: nextActive,
      });
    } else {
      returnedUser = {
        id,
        name: "کاربر",
        email: targetEmail,
        role: targetRole,
        phone: null,
        bio: null,
        isActive: nextActive,
        isBanned: nextBanned,
        createdAt: new Date().toISOString(),
      };
    }

    writeLocalDb(db, storage);
    dispatchRealtimeUpdate("users", "UPDATE", {
      newRecord: {
        id: returnedUser.id,
        email: returnedUser.email,
        role: returnedUser.role,
        is_banned: nextBanned,
        is_active: nextActive,
      },
    });
    return { user: returnedUser } as T;
  }

  if (method === "POST" && pathname === "/api/uploads") {
    requireUser(db, storage, headers);
    if (typeof FormData !== "undefined" && options.body instanceof FormData) {
      const file = options.body.get("file");
      const folder = String(options.body.get("folder") || "lessons");
      if (file && file instanceof Blob) {
        try {
          const uploaded = await uploadCourseAssetToSupabase(file, { folder });
          return { url: uploaded.url, path: uploaded.path } as T;
        } catch (err) {
          throw new LocalApiError(
            err instanceof Error
              ? err.message
              : "خطا در آپلود فایل به فضای ابری Supabase.",
            502
          );
        }
      }
    }
    throw new LocalApiError("فایل معتبری برای آپلود انتخاب نشده است.", 400);
  }

  // --- PLATFORM SETTINGS ---
  if (method === "GET" && pathname === "/api/settings") {
    const remote = await fetchSupabaseSiteSettings();
    if (remote.ok && remote.data) {
      db.settings = mergePlatformSettings({
        ...db.settings,
        ...remote.data,
      });
      writeLocalDb(db, storage, { syncSettings: true });
    }
    return { settings: mergePlatformSettings(db.settings) } as T;
  }

  if (method === "PUT" && pathname === "/api/admin/settings") {
    requireAdminUser(db, storage, headers);
    const merged = mergePlatformSettings({
      ...mergePlatformSettings(db.settings),
      ...(body ?? {}),
    });
    db.settings = merged;
    writeLocalDb(db, storage, { syncSettings: true });
    dispatchRealtimeUpdate("site_settings", "UPDATE", {
      newRecord: { id: 1, data: merged },
    });
    await saveSupabaseSiteSettings(merged);
    return { settings: merged } as T;
  }

  if (method === "POST" && pathname === "/api/admin/settings/reset") {
    requireAdminUser(db, storage, headers);
    db.settings = { ...DEFAULT_PLATFORM_SETTINGS };
    writeLocalDb(db, storage, { syncSettings: true });
    dispatchRealtimeUpdate("site_settings", "UPDATE", {
      newRecord: { id: 1, data: db.settings },
    });
    await saveSupabaseSiteSettings(db.settings);
    return { settings: db.settings } as T;
  }

  throw new LocalApiError(`مسیر درخواستی یافت نشد: ${method} ${pathname}`, 404);
}
