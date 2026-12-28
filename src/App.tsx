import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Toaster } from 'sonner';
import { useAuthStore, useSettingsStore } from '@/stores';
import { useNotificationStore } from '@/stores/notificationStore';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { GlobalPaywall } from '@/components/ingenio/GlobalPaywall';
import { MaintenanceOverlay } from '@/components/shared/MaintenanceOverlay';
import { PageLoader } from '@/components/shared/PageLoader';
import { ACADEMIC_ROLES, ADMIN_ROLES, SELLER_ROLES } from '@/lib/access';
import { currentTokenUserId } from '@/lib/session';

// Layouts
import AdminLayout from '@/layouts/AdminLayout';
import SellerLayout from '@/layouts/SellerLayout';
import ClientLayout from '@/layouts/ClientLayout';
import IngenioLayout from '@/layouts/IngenioLayout';

// Public Pages
const LandingPage = lazy(() => import('@/pages/public/LandingPage'));
const MarketplacePage = lazy(() => import('@/pages/public/MarketplacePage'));
const LoginPage = lazy(() => import('@/pages/public/LoginPage'));
const RegisterPage = lazy(() => import('@/pages/public/RegisterPage'));
const StorePage = lazy(() => import('@/pages/public/StorePage'));
const ProductDetailPage = lazy(() => import('@/pages/public/ProductDetailPage'));
const CoursePublicPage = lazy(() => import('@/pages/public/CoursePublicPage'));
const PricingPage = lazy(() => import('@/pages/public/PricingPage'));
const PresentacionE1 = lazy(() => import('@/pages/public/PresentacionE1'));
const PresentacionE2 = lazy(() => import('@/pages/public/PresentacionE2'));
const ForgotPasswordPage = lazy(() => import('@/pages/public/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('@/pages/public/ResetPasswordPage'));
const OpenStorePage = lazy(() => import('@/pages/public/OpenStorePage'));
const NotFoundPage = lazy(() => import('@/pages/public/NotFoundPage'));

// Admin Pages
const AdminDashboard = lazy(() => import('@/pages/admin/Dashboard'));
const AdminStores = lazy(() => import('@/pages/admin/Stores'));
const AdminUsers = lazy(() => import('@/pages/admin/Users'));
const AdminProducts = lazy(() => import('@/pages/admin/Products'));
const AdminOrders = lazy(() => import('@/pages/admin/Orders'));
const AdminFinances = lazy(() => import('@/pages/admin/Finances'));
const AdminTransactions = lazy(() => import('@/pages/admin/Transactions'));
const AdminWithdrawals = lazy(() => import('@/pages/admin/Withdrawals'));
const AdminCredits = lazy(() => import('@/pages/admin/Credits'));
const AdminReports = lazy(() => import('@/pages/admin/Reports'));
const AdminIngenio = lazy(() => import('@/pages/admin/Ingenio'));
const AdminIngenioMaterials = lazy(() => import('@/pages/admin/IngenioMaterials'));
const AdminIngenioSubscriptions = lazy(() => import('@/pages/admin/IngenioSubscriptions'));
const AdminPushNotifications = lazy(() => import('@/pages/admin/PushNotifications'));
const AdminPlans = lazy(() => import('@/pages/admin/Plans'));
const AdminSellerSubscriptions = lazy(() => import('@/pages/admin/SellerSubscriptions'));
const AdminSettings = lazy(() => import('@/pages/admin/Settings'));
const AdminProfile = lazy(() => import('@/pages/admin/Profile'));
const AdminManual = lazy(() => import('@/pages/admin/Manual'));
const AdminAffiliates = lazy(() => import('@/pages/admin/Affiliates'));

// Seller Pages
const SellerDashboard = lazy(() => import('@/pages/seller/Dashboard'));
const SellerStore = lazy(() => import('@/pages/seller/Store'));
const SellerProducts = lazy(() => import('@/pages/seller/Products'));
const SellerOrders = lazy(() => import('@/pages/seller/Orders'));
const SellerSales = lazy(() => import('@/pages/seller/Sales'));
const SellerPOS = lazy(() => import('@/pages/seller/POS'));
const SellerWithdrawals = lazy(() => import('@/pages/seller/Withdrawals'));
const SellerReports = lazy(() => import('@/pages/seller/Reports'));
const SellerSuppliers = lazy(() => import('@/pages/seller/Suppliers'));
const SellerCustomers = lazy(() => import('@/pages/seller/Customers'));
const SellerPurchases = lazy(() => import('@/pages/seller/Purchases'));
const SellerGestion = lazy(() => import('@/pages/seller/Gestion'));
const SellerProfile = lazy(() => import('@/pages/seller/Profile'));
const SellerSettings = lazy(() => import('@/pages/seller/Settings'));
const SellerPlans = lazy(() => import('@/pages/seller/SellerPlans'));
const SellerManual = lazy(() => import('@/pages/seller/Manual'));
const SellerAffiliates = lazy(() => import('@/pages/seller/Affiliates'));

// Client Pages
const ClientDashboard = lazy(() => import('@/pages/client/Home'));
const ClientStores = lazy(() => import('@/pages/client/Stores'));
const ClientStoreDetail = lazy(() => import('@/pages/client/Store'));
const ClientScan = lazy(() => import('@/pages/client/Scan'));
const ClientWallet = lazy(() => import('@/pages/client/Wallet'));
const ClientFavorites = lazy(() => import('@/pages/client/Favorites'));
const ClientMyBids = lazy(() => import('@/pages/client/MyBids'));
const TransferMoney = lazy(() => import('@/pages/client/TransferMoney'));
const DepositPage = lazy(() => import('@/pages/client/Deposit'));
const ClientCard = lazy(() => import('@/pages/client/Card'));
const ClientOrders = lazy(() => import('@/pages/client/Orders'));
const ClientOrderDetail = lazy(() => import('@/pages/client/OrderDetail'));
const ClientProfile = lazy(() => import('@/pages/client/Profile'));
const ClientCredits = lazy(() => import('@/pages/client/Credits'));
const ClientIngenio = lazy(() => import('@/pages/client/Ingenio'));
const ClientIngenioStudy = lazy(() => import('@/pages/client/IngenioStudy'));
const ClientCourses = lazy(() => import('@/pages/client/Courses'));
const ClientCourseDetail = lazy(() => import('@/pages/client/CourseDetail'));
const ClientNotifications = lazy(() => import('@/pages/client/Notifications'));
const ClientProduct = lazy(() => import('@/pages/client/Product'));
const ClientCart = lazy(() => import('@/pages/client/Cart'));
const ClientCheckout = lazy(() => import('@/pages/client/Checkout'));
const ClientManual = lazy(() => import('@/pages/client/Manual'));
const ClientAffiliates = lazy(() => import('@/pages/client/Affiliates'));
import { affiliatesApi } from '@/lib/api';
import { getVisitorId } from '@/lib/affiliate';

// Ingenio Pages
const IngenioDashboard = lazy(() => import('@/pages/ingenio/Dashboard'));
const IngenioBudget = lazy(() => import('@/pages/ingenio/Budget'));
const IngenioAccounts = lazy(() => import('@/pages/ingenio/Accounts'));
const AulaHome = lazy(() => import('@/pages/ingenio/aula/AulaHome'));
const AulaCatalog = lazy(() => import('@/pages/ingenio/aula/AulaCatalog'));
const AulaClassroom = lazy(() => import('@/pages/ingenio/aula/AulaClassroom'));
const AulaCalendar = lazy(() => import('@/pages/ingenio/aula/AulaCalendar'));
const AulaMembership = lazy(() => import('@/pages/ingenio/aula/AulaMembership'));
const AulaLibrary = lazy(() => import('@/pages/ingenio/aula/AulaLibrary'));
import AcademicLayout from '@/layouts/AcademicLayout';
const LiveClassRoom = lazy(() => import('@/pages/academy/LiveClassRoom'));
const AulaJoin = lazy(() => import('@/pages/academy/AulaJoin'));
const AcademicDashboard = lazy(() => import('@/pages/academic/AcademicDashboard'));
const AcademicClassrooms = lazy(() => import('@/pages/academic/AcademicClassrooms'));
const AcademicClassroomDetail = lazy(() => import('@/pages/academic/AcademicClassroomDetail'));
const AcademicCalendar = lazy(() => import('@/pages/academic/AcademicCalendar'));
const AdminAcademyDashboard = lazy(() => import('@/pages/admin/academy/AcademyDashboard'));
const AdminAcademyClassrooms = lazy(() => import('@/pages/admin/academy/AcademyClassrooms'));
const AdminAcademyClassroomDetail = lazy(() => import('@/pages/admin/academy/AcademyClassroomDetail'));
const AdminAcademyStaff = lazy(() => import('@/pages/admin/academy/AcademyStaff'));
const AdminAcademyPlans = lazy(() => import('@/pages/admin/academy/AcademyPlans'));
const AdminAcademyCalendar = lazy(() => import('@/pages/admin/academy/AcademyCalendar'));
const AdminAcademySettings = lazy(() => import('@/pages/admin/academy/AcademySettings'));
const AdminAcademyLibrary = lazy(() => import('@/pages/admin/academy/AcademyLibrary'));
const IngenioAccountDetail = lazy(() => import('@/pages/ingenio/AccountDetail'));
const IngenioReports = lazy(() => import('@/pages/ingenio/Reports'));
const IngenioAcademy = lazy(() => import('@/pages/ingenio/Academy'));
const IngenioMaterials = lazy(() => import('@/pages/ingenio/Materials'));
const IngenioCourseDetail = lazy(() => import('@/pages/ingenio/CourseDetail'));
const IngenioProfile = lazy(() => import('@/pages/ingenio/Profile'));

function App() {
  const { fetchCurrentUser, isHydrated, user } = useAuthStore();
  const { fetchSettings, settings } = useSettingsStore();

  useEffect(() => {
    fetchCurrentUser();
    fetchSettings();
  }, [fetchCurrentUser, fetchSettings]);

  // Si en otra pestaña se cerró la sesión o entró otra cuenta, esta pestaña no puede seguir mostrando el panel anterior
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== 'oscorp-token') return;
      const shown = useAuthStore.getState().user?.id;
      if (shown && currentTokenUserId() !== shown) window.location.reload();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Avisos al instante: el servidor avisa por tiempo real y la campanita se actualiza sin esperar el sondeo
  useEffect(() => {
    if (!user?.id) return;
    let disposed = false;
    let off: (() => void) | undefined;
    let closeStale: (() => void) | undefined;
    import('@/lib/realtime').then(({ getRealtime, closeStaleRealtime }) => {
      closeStale = closeStaleRealtime;
      const socket = getRealtime();
      if (disposed || !socket) return;
      const refresh = () => { useNotificationStore.getState().fetchNotifications(); };
      socket.on('notification:new', refresh);
      off = () => { socket.off('notification:new', refresh); };
    }).catch(() => {});
    return () => { disposed = true; off?.(); closeStale?.(); };
  }, [user?.id]);

  // Afiliados: los clics hechos antes de iniciar sesión en este navegador quedan asociados al usuario
  useEffect(() => {
    if (user?.id) affiliatesApi.claimVisitor(getVisitorId()).catch(() => {});
  }, [user?.id]);

  // Splash Screen Logic
  useEffect(() => {
    if (isHydrated) {
      const splash = document.getElementById('splash');
      if (splash) {
        splash.classList.add('hide');
        setTimeout(() => splash.remove(), 500);
      }
    }
  }, [isHydrated]);

  const isMaintenanceActive = settings.maintenance_mode === 'true';
  const isAdmin = !!user?.roles?.includes('superadmin');

  if (!isHydrated) return null;

  const router = (
    <BrowserRouter>
      <AppContent isMaintenanceActive={isMaintenanceActive} isAdmin={isAdmin} />
    </BrowserRouter>
  );

  // El proveedor de Google vive en GoogleSignInButton (solo login/registro): así su script no se descarga en todas las páginas
  return router;
}

function AppContent({ isMaintenanceActive, isAdmin }: { isMaintenanceActive: boolean, isAdmin: boolean }) {
  const location = useLocation();
  useEffect(() => {
    if (!location.hash) window.scrollTo(0, 0);
  }, [location.pathname, location.hash]);
  const isLoginPage = location.pathname === '/login';
  const isRegisterPage = location.pathname === '/register';

  // If maintenance is active, only admin can bypass
  // Public users see overlay unless they are trying to login (to let admin in)
  if (isMaintenanceActive && !isAdmin && !isLoginPage) {
    if (isRegisterPage) {
      return <MaintenanceOverlay />;
    }
    return <MaintenanceOverlay />;
  }

  return (
    <>
      {/* Cada pantalla se descarga recién cuando se abre (carga diferida): el primer ingreso baja mucho menos */}
      <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* Public Routes */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/institucional" element={<LandingPage />} />
        <Route path="/marketplace" element={<MarketplacePage />} />
        <Route path="/carrito" element={<ClientCart />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/tienda/:slug" element={<StorePage />} />
        <Route path="/producto/:slug" element={<ProductDetailPage />} />
        <Route path="/curso/:slug" element={<CoursePublicPage />} />
        <Route path="/precios" element={<PricingPage />} />
        <Route path="/presentacion-e1" element={<PresentacionE1 />} />
        <Route path="/presentacion-e2" element={<PresentacionE2 />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        {/* Admin Routes */}
          <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRoles={ADMIN_ROLES} verified>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<AdminDashboard />} />
          <Route path="tiendas" element={<AdminStores />} />
          <Route path="usuarios" element={<AdminUsers />} />
          <Route path="productos" element={<AdminProducts />} />
          <Route path="pedidos" element={<AdminOrders />} />
          <Route path="afiliados" element={<AdminAffiliates />} />
          <Route path="finanzas" element={<AdminFinances />} />
          <Route path="transacciones" element={<AdminTransactions />} />
          <Route path="retiros" element={<AdminWithdrawals />} />
          <Route path="creditos" element={<AdminCredits />} />
          <Route path="reportes" element={<AdminReports />} />
          <Route path="ingenio" element={<AdminIngenio />} />
          {/* Los avisos "Solicitud de acceso a curso" apuntan a /admin/cursos: los cursos se administran en Ingenio */}
          <Route path="cursos" element={<Navigate to="/admin/ingenio" replace />} />
          <Route path="ingenio/materiales" element={<AdminIngenioMaterials />} />
          <Route path="ingenio/suscripciones" element={<AdminIngenioSubscriptions />} />
          <Route path="academia" element={<AdminAcademyDashboard />} />
          <Route path="academia/aulas" element={<AdminAcademyClassrooms />} />
          <Route path="academia/aulas/:id" element={<AdminAcademyClassroomDetail />} />
          <Route path="academia/capacitadores" element={<AdminAcademyStaff />} />
          <Route path="academia/planes" element={<AdminAcademyPlans />} />
          <Route path="academia/calendario" element={<AdminAcademyCalendar />} />
          <Route path="academia/configuracion" element={<AdminAcademySettings />} />
          <Route path="academia/biblioteca" element={<AdminAcademyLibrary />} />
          <Route path="campanas" element={<AdminPushNotifications />} />
          <Route path="planes" element={<AdminPlans />} />
          <Route path="planes/suscripciones" element={<AdminSellerSubscriptions />} />
          <Route path="configuracion" element={<AdminSettings />} />
          <Route path="perfil" element={<AdminProfile />} />
          <Route path="manual" element={<AdminManual />} />
          <Route path="notificaciones" element={<ClientNotifications />} />
        </Route>

        {/* Seller Routes */}
          <Route
          path="/vendedor"
          element={
            <ProtectedRoute allowedRoles={SELLER_ROLES} denied={<OpenStorePage />}>
              <SellerLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<SellerDashboard />} />
          <Route path="tienda" element={<SellerStore />} />
          <Route path="productos" element={<SellerProducts />} />
          <Route path="pedidos" element={<SellerOrders />} />
          <Route path="ventas" element={<SellerSales />} />
          <Route path="afiliados" element={<SellerAffiliates />} />
          <Route path="pos" element={<SellerPOS />} />
          <Route path="retiros" element={<SellerWithdrawals />} />
          <Route path="reportes" element={<SellerReports />} />
          <Route path="proveedores" element={<SellerSuppliers />} />
          <Route path="clientes" element={<SellerCustomers />} />
          <Route path="compras" element={<SellerPurchases />} />
          <Route path="gestion" element={<SellerGestion />} />
          <Route path="perfil" element={<SellerProfile />} />
          <Route path="configuracion" element={<SellerSettings />} />
          <Route path="notificaciones" element={<ClientNotifications />} />
          <Route path="planes" element={<SellerPlans />} />
          <Route path="manual" element={<SellerManual />} />
        </Route>

        {/* Client App Routes */}
          <Route
          path="/app"
          element={
            <ProtectedRoute>
              <ClientLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<ClientDashboard />} />
          <Route path="tiendas" element={<ClientStores />} />
          <Route path="tiendas/:slug" element={<StorePage />} />
          <Route path="tienda" element={<ClientStoreDetail />} />
          <Route path="tienda/:slug" element={<StorePage />} />
          <Route path="producto/:id" element={<ClientProduct />} />
          <Route path="escanear" element={<ClientScan />} />
          <Route path="wallet" element={<ClientWallet />} />
          <Route path="wallet/transferir" element={<TransferMoney />} />
          <Route path="wallet/recargar" element={<DepositPage />} />
          <Route path="wallet/retirar" element={<SellerWithdrawals />} />
          <Route path="afiliados" element={<ClientAffiliates />} />
          <Route path="favoritos" element={<ClientFavorites />} />
          <Route path="mis-ofertas" element={<ClientMyBids />} />
          <Route path="tarjeta" element={<ClientCard />} />
          <Route path="pedidos" element={<ClientOrders />} />
          <Route path="pedidos/:id" element={<ClientOrderDetail />} />
          <Route path="perfil" element={<ClientProfile />} />
          <Route path="creditos" element={<ClientCredits />} />
          <Route path="ingenio" element={<ClientIngenio />} />
          <Route path="ingenio/estudiar" element={<ClientIngenioStudy />} />
          <Route path="cursos" element={<ClientCourses />} />
          <Route path="cursos/:id" element={<ClientCourseDetail />} />
          <Route path="notificaciones" element={<ClientNotifications />} />
          <Route path="carrito" element={<ClientCart />} />
          <Route path="checkout" element={<ClientCheckout />} />
          <Route path="manual" element={<ClientManual />} />
        </Route>

        <Route
          path="/ingenio"
          element={
            <ProtectedRoute>
              <IngenioLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<IngenioDashboard />} />
          <Route path="cuentas" element={<IngenioAccounts />} />
          <Route path="aula" element={<AulaHome />} />
          <Route path="aula/catalogo" element={<AulaCatalog />} />
          <Route path="aula/calendario" element={<AulaCalendar />} />
          <Route path="aula/membresia" element={<AulaMembership />} />
          <Route path="aula/biblioteca" element={<AulaLibrary />} />
          <Route path="aula/:id" element={<AulaClassroom />} />
          <Route path="cuentas/:id" element={<IngenioAccountDetail />} />
          <Route path="presupuesto" element={<IngenioBudget />} />
          <Route path="reportes" element={<IngenioReports />} />
          <Route path="academia" element={<IngenioAcademy />} />
          <Route path="materiales" element={<IngenioMaterials />} />
          <Route path="cursos/:id" element={<IngenioCourseDetail />} />
          <Route path="wallet" element={<Navigate to="/app/wallet" replace />} />
          <Route path="profile" element={<IngenioProfile />} />
          <Route path="notificaciones" element={<ClientNotifications />} />
        </Route>

        {/* Academia: enlace para compartir un aula (oscorp.com.py/aula/CODIGO). Sin sesión → login y vuelve */}
        <Route
          path="/aula/:code"
          element={
            <ProtectedRoute>
              <AulaJoin />
            </ProtectedRoute>
          }
        />

        {/* Academia: sala de clase en vivo (pantalla completa; el servidor valida el acceso) */}
        <Route
          path="/vivo/:sessionId"
          element={
            <ProtectedRoute>
              <LiveClassRoom />
            </ProtectedRoute>
          }
        />

        {/* Academia: panel del capacitador (misma cuenta OSCORP, web y app) */}
        <Route
          path="/capacitador"
          element={
            <ProtectedRoute allowedRoles={ACADEMIC_ROLES}>
              <AcademicLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<AcademicDashboard />} />
          <Route path="aulas" element={<AcademicClassrooms />} />
          <Route path="aulas/:id" element={<AcademicClassroomDetail />} />
          <Route path="calendario" element={<AcademicCalendar />} />
        </Route>

        {/* Fallback */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      </Suspense>
      <Toaster position="top-right" richColors />
      <GlobalPaywall />
    </>
  );
}

export default App;
