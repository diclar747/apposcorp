import type { BillingCycle } from '@/types';
// API Client for Oscorp Platform
const API_URL = '/api';

// Helper to get token
const getToken = () => localStorage.getItem('oscorp-token') || sessionStorage.getItem('oscorp-token');

/** Error de la API con su código HTTP (401 = sesión inválida, 403 = sin permiso, etc.). */
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// Generic fetch with auth
export async function fetchWithAuth(url: string, options: RequestInit = {}) {
  const token = getToken();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...options.headers as Record<string, string>,
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_URL}${url}`, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    // Let the calling code handle unauthorized errors
    // Instead of forcing a hard redirect here
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Unknown error' }));
    throw new ApiError(error.details || error.error || `HTTP ${response.status}`, response.status);
  }

  return response.json();
}

// Auth API
export const authApi = {
  login: (email: string, password: string) =>
    fetchWithAuth('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (data: any) =>
    fetchWithAuth('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  loginWithGoogle: (credential: string, role?: 'client' | 'seller' | 'ingenio') =>
    fetchWithAuth('/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential, role }),
    }),

  resendVerification: (email: string) =>
    fetchWithAuth('/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  addRole: (role: string) =>
    fetchWithAuth('/auth/add-role', {
      method: 'POST',
      body: JSON.stringify({ role }),
    }),

  getMe: () => fetchWithAuth('/auth/me'),

  updateMe: (data: any) =>
    fetchWithAuth('/auth/me', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  impersonate: (userId: string) =>
    fetchWithAuth(`/auth/impersonate/${userId}`, { method: 'POST' }),

  changePassword: (currentPassword: string, newPassword: string) =>
    fetchWithAuth('/auth/me/password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
};

// Users API
export const usersApi = {
  getAll: () => fetchWithAuth('/users'),
  getById: (id: string) => fetchWithAuth(`/users/${id}`),
  create: (data: any) =>
    fetchWithAuth('/users', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateStatus: (id: string, isActive: boolean) =>
    fetchWithAuth(`/users/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    }),
  delete: (id: string) =>
    fetchWithAuth(`/users/${id}`, {
      method: 'DELETE',
    }),
  updateSellerProfile: (data: any) =>
    fetchWithAuth('/users/seller-profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  updateSellerProfileById: (userId: string, data: any) =>
    fetchWithAuth(`/users/${userId}/seller-profile`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  updateBankData: (data: any) =>
    fetchWithAuth('/users/me/bank-data', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  search: (query: string) => fetchWithAuth(`/users/search?query=${query}`),
  update: (id: string, data: any) =>
    fetchWithAuth(`/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  updateProfile: (data: any) =>
    fetchWithAuth('/users/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  updatePassword: (data: any) =>
    fetchWithAuth('/users/change-password', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  updateIngenio: (id: string, hasAccess: boolean, installmentsPaid?: number, totalInstallments?: number) =>
    fetchWithAuth(`/users/${id}/ingenio`, {
      method: 'PATCH',
      body: JSON.stringify({ hasAccess, installmentsPaid, totalInstallments }),
    }),
  getPreferences: () => fetchWithAuth('/users/me/preferences'),
  updatePreferences: (data: any) =>
    fetchWithAuth('/users/me/preferences', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  assignPlan: (userId: string, data: { planId?: string; billingCycle?: BillingCycle; customCommission?: number }) =>
    fetchWithAuth(`/users/${userId}/plan`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  // Prueba gratis manual (admin): da o extiende días; endTrial la cierra ya
  grantTrial: (userId: string, days: number) =>
    fetchWithAuth(`/users/${userId}/trial`, {
      method: 'POST',
      body: JSON.stringify({ days }),
    }),
  endTrial: (userId: string) =>
    fetchWithAuth(`/users/${userId}/trial`, { method: 'DELETE' }),
  assignCourse: (userId: string, courseId: string) =>
    fetchWithAuth(`/users/${userId}/courses/${courseId}`, {
      method: 'POST',
    }),
  removeCourse: (userId: string, courseId: string) =>
    fetchWithAuth(`/users/${userId}/courses/${courseId}`, {
      method: 'DELETE',
    }),
  upgradeToClient: () => fetchWithAuth('/users/upgrade-to-client', { method: 'POST' }),
};

// Plans API
export const plansApi = {
  getAll: () => fetchWithAuth('/plans'),
  getById: (id: string) => fetchWithAuth(`/plans/${id}`),
  create: (data: any) =>
    fetchWithAuth('/plans', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: any) =>
    fetchWithAuth(`/plans/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchWithAuth(`/plans/${id}`, {
      method: 'DELETE',
    }),
  getPublic: () => fetchWithAuth('/plans'),
};

// Products API
export const commentsApi = {
  list: (productId: string) => fetchWithAuth(`/comments/product/${productId}`),
  create: (productId: string, body: string) =>
    fetchWithAuth(`/comments/product/${productId}`, { method: 'POST', body: JSON.stringify({ body }) }),
  moderation: () => fetchWithAuth('/comments/moderation'),
  moderate: (id: string, status: 'approved' | 'hidden') =>
    fetchWithAuth(`/comments/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
};

export const favoritesApi = {
  ids: () => fetchWithAuth('/favorites/ids'),
  list: () => fetchWithAuth('/favorites'),
  add: (productId: string) => fetchWithAuth(`/favorites/${productId}`, { method: 'POST' }),
  remove: (productId: string) => fetchWithAuth(`/favorites/${productId}`, { method: 'DELETE' }),
};

export const auctionsApi = {
  get: (productId: string) => fetchWithAuth(`/auctions/${productId}`),
  bid: (productId: string, amount: number) =>
    fetchWithAuth(`/auctions/${productId}/bids`, { method: 'POST', body: JSON.stringify({ amount }) }),
  mine: () => fetchWithAuth('/auctions/mine'),
  bidders: (productId: string) => fetchWithAuth(`/auctions/${productId}/bidders`),
  list: () => fetchWithAuth('/auctions'),
};

export const productsApi = {
  getAll: (params?: { category?: string; search?: string; sellerId?: string }) => {
    const query = new URLSearchParams(params as Record<string, string>).toString();
    return fetchWithAuth(`/products${query ? `?${query}` : ''}`);
  },
  getFeatured: () => fetchWithAuth('/products/featured'),
  getById: (id: string) => fetchWithAuth(`/products/${id}`),
  // Página pública del producto (por slug o id)
  getPublic: (slug: string) => fetchWithAuth(`/products/public/${encodeURIComponent(slug)}`),
  create: (data: any) =>
    fetchWithAuth('/products', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: any) =>
    fetchWithAuth(`/products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchWithAuth(`/products/${id}`, {
      method: 'DELETE',
    }),
};

// Orders API
export const ordersApi = {
  getAll: (as: 'buyer' | 'seller' | 'admin' = 'buyer') =>
    fetchWithAuth(`/orders?as=${as}`),
  getById: (id: string) => fetchWithAuth(`/orders/${id}`),
  // Compra online: un pedido por tienda
  checkout: (data: any) =>
    fetchWithAuth('/orders/checkout', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  create: (data: any) =>
    fetchWithAuth('/orders', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateStatus: (id: string, status: string, description?: string) =>
    fetchWithAuth(`/orders/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, description }),
    }),
};

// Wallet API
export const walletApi = {
  getWallet: () => fetchWithAuth('/wallet'),
  getTransactions: (params?: { limit?: number; offset?: number }) => {
    const query = new URLSearchParams(params as Record<string, string>).toString();
    return fetchWithAuth(`/wallet/transactions${query ? `?${query}` : ''}`);
  },
  deposit: (amount: number, description?: string, receiptUrl?: string) =>
    fetchWithAuth('/wallet/deposit', {
      method: 'POST',
      body: JSON.stringify({ amount, description, receiptUrl }),
    }),
  transfer: (toUserId: string, amount: number, description?: string, pin?: string) =>
    fetchWithAuth('/wallet/transfer', {
      method: 'POST',
      body: JSON.stringify({ toUserId, amount, description, pin }),
    }),
  approveDeposit: (id: string) =>
    fetchWithAuth(`/wallet/approve-deposit/${id}`, { method: 'POST' }),
  rejectDeposit: (id: string) =>
    fetchWithAuth(`/wallet/reject-deposit/${id}`, { method: 'POST' }),
  getPinStatus: () => fetchWithAuth('/wallet/pin-status'),
  // Manda al email de la cuenta el código para crear el PIN (o, con reset, para reemplazar uno olvidado)
  sendPinCode: (reset: boolean): Promise<{ email: string; resendIn: number }> =>
    fetchWithAuth('/wallet/pin/code', {
      method: 'POST',
      body: JSON.stringify({ reset }),
    }),
  setPin: (pin: string, code: string, reset: boolean) =>
    fetchWithAuth('/wallet/pin/set', {
      method: 'POST',
      body: JSON.stringify({ pin, code, reset }),
    }),
  verifyPin: (pin: string) =>
    fetchWithAuth('/wallet/pin/verify', {
      method: 'POST',
      body: JSON.stringify({ pin }),
    }),
  changePin: (currentPin: string, newPin: string) =>
    fetchWithAuth('/wallet/pin/change', {
      method: 'POST',
      body: JSON.stringify({ currentPin, newPin }),
    }),
  getCard: () => fetchWithAuth('/wallet/card'),
  updateCardDesign: (design: string) =>
    fetchWithAuth('/wallet/card/design', {
      method: 'PATCH',
      body: JSON.stringify({ design }),
    }),
  withdraw: (amount: number, description: string, pin: string) =>
    fetchWithAuth('/wallet/withdraw', {
      method: 'POST',
      body: JSON.stringify({ amount, description, pin }),
    }),
  getAllTransactions: () => fetchWithAuth('/wallet/all-transactions'),
  approveWithdrawal: (id: string) =>
    fetchWithAuth(`/wallet/approve-withdrawal/${id}`, { method: 'POST' }),
  rejectWithdrawal: (id: string) =>
    fetchWithAuth(`/wallet/reject-withdrawal/${id}`, { method: 'POST' }),
  cancelDeposit: (id: string) =>
    fetchWithAuth(`/wallet/cancel-deposit/${id}`, { method: 'POST' }),
  cancelWithdrawal: (id: string) =>
    fetchWithAuth(`/wallet/cancel-withdrawal/${id}`, { method: 'POST' }),
  adminAdjustment: (userId: string, amount: number, reason: string) =>
    fetchWithAuth(`/wallet/admin-adjustment/${userId}`, {
      method: 'POST',
      body: JSON.stringify({ amount, reason }),
    }),
};


// Credits API
export const creditsApi = {
  getAll: () => fetchWithAuth('/credits'),
  getById: (id: string) => fetchWithAuth(`/credits/${id}`),
  create: (data: any) =>
    fetchWithAuth('/credits', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  approve: (id: string) =>
    fetchWithAuth(`/credits/${id}/approve`, {
      method: 'PATCH',
    }),
  reject: (id: string, reason?: string) =>
    fetchWithAuth(`/credits/${id}/reject`, {
      method: 'PATCH',
      body: JSON.stringify({ reason }),
    }),
  cancel: (id: string) =>
    fetchWithAuth(`/credits/${id}/cancel`, {
      method: 'PATCH',
    }),
  update: (id: string, data: any) =>
    fetchWithAuth(`/credits/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  remove: (id: string) =>
    fetchWithAuth(`/credits/${id}`, {
      method: 'DELETE',
    }),
  payInstallment: (id: string, installmentId: string, paymentMethod: string) =>
    fetchWithAuth(`/credits/${id}/pay`, {
      method: 'POST',
      body: JSON.stringify({ installmentId, paymentMethod }),
    }),
  uploadDocuments: async (creditId: string, files: { file: File; type: string }[]) => {
    const formData = new FormData();
    files.forEach(({ file, type }) => {
      formData.append('documents', file);
      formData.append('types', type);
    });
    const token = getToken();
    const res = await fetch(`${API_URL}/credits/${creditId}/documents`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error' }));
      throw new Error(err.error || `HTTP ${res.status}`);
    }
    return res.json();
  },
  getAllAdmin: () => fetchWithAuth('/credits/admin/all'),
};

// Notifications API
export const notificationsApi = {
  getAll: () => fetchWithAuth('/notifications'),
  markAsRead: (id: string) =>
    fetchWithAuth(`/notifications/${id}/read`, {
      method: 'PATCH',
    }),
  markAllAsRead: () =>
    fetchWithAuth('/notifications/read-all', {
      method: 'PATCH',
    }),
  sendBroadcast: (data: { title: string; message: string; targetRole: string; actionUrl?: string; imageUrl?: string }) =>
    fetchWithAuth('/notifications/broadcast', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  trackClick: (id: string) =>
    fetchWithAuth(`/notifications/${id}/click`, {
      method: 'PATCH',
    }),
};

export const campaignsApi = {
  getAll: () => fetchWithAuth('/campaigns'),
  create: (data: any) =>
    fetchWithAuth('/campaigns', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: any) =>
    fetchWithAuth(`/campaigns/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchWithAuth(`/campaigns/${id}`, {
      method: 'DELETE',
    }),
  send: (id: string) =>
    fetchWithAuth(`/campaigns/${id}/send`, {
      method: 'POST',
    }),
};

// Push Notifications API
export const pushApi = {
  getStats: () => fetchWithAuth('/push/stats'),
  getStatus: () => fetchWithAuth('/push/status'),
};

// Suppliers API
export const suppliersApi = {
  getAll: () => fetchWithAuth('/suppliers'),
  create: (data: any) =>
    fetchWithAuth('/suppliers', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: any) =>
    fetchWithAuth(`/suppliers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchWithAuth(`/suppliers/${id}`, {
      method: 'DELETE',
    }),
};

// Customers API
export const customersApi = {
  getAll: () => fetchWithAuth('/customers'),
  create: (data: any) =>
    fetchWithAuth('/customers', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: any) =>
    fetchWithAuth(`/customers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchWithAuth(`/customers/${id}`, {
      method: 'DELETE',
    }),
};

// Seller Management API
export const managementApi = {
  getSummary: () => fetchWithAuth('/seller-management/summary'),
  getCategories: () => fetchWithAuth('/seller-management/categories'),
  createCategory: (data: any) =>
    fetchWithAuth('/seller-management/categories', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateCategory: (id: string, data: any) =>
    fetchWithAuth(`/seller-management/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteCategory: (id: string) =>
    fetchWithAuth(`/seller-management/categories/${id}`, {
      method: 'DELETE',
    }),
  getMovements: (params?: { type?: string; categoryId?: string; limit?: number; offset?: number }) => {
    const query = new URLSearchParams(params as Record<string, string>).toString();
    return fetchWithAuth(`/seller-management/movements${query ? `?${query}` : ''}`);
  },
  createMovement: (data: any) =>
    fetchWithAuth('/seller-management/movements', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  deleteMovement: (id: string) =>
    fetchWithAuth(`/seller-management/movements/${id}`, {
      method: 'DELETE',
    }),
  seedCategories: () =>
    fetchWithAuth('/seller-management/seed-categories', {
      method: 'POST',
    }),
};

// Purchases API
export const purchasesApi = {
  getAll: () => fetchWithAuth('/purchases'),
  create: (data: any) =>
    fetchWithAuth('/purchases', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchWithAuth(`/purchases/${id}`, {
      method: 'DELETE',
    }),
};

// Courses API
export const coursesApi = {
  getAll: (all?: boolean) => fetchWithAuth(`/courses${all ? '?all=true' : ''}`),
  getById: (id: string) => fetchWithAuth(`/courses/${id}`),
  getPublic: (slug: string) => fetchWithAuth(`/courses/public/${encodeURIComponent(slug)}`),
  getMyCourses: () => fetchWithAuth('/courses/my/enrollments'),
  create: (data: any) =>
    fetchWithAuth('/courses', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: any) =>
    fetchWithAuth(`/courses/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchWithAuth(`/courses/${id}`, {
      method: 'DELETE',
    }),
  enroll: (id: string, visitorId?: string) =>
    fetchWithAuth(`/courses/${id}/enroll`, {
      method: 'POST',
      body: JSON.stringify({ visitorId }),
    }),
  requestAccess: (id: string) =>
    fetchWithAuth(`/courses/${id}/request`, {
      method: 'POST',
    }),
  // Modules
  addModule: (courseId: string, data: any) =>
    fetchWithAuth(`/courses/${courseId}/modules`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateModule: (moduleId: string, data: any) =>
    fetchWithAuth(`/courses/modules/${moduleId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteModule: (moduleId: string) =>
    fetchWithAuth(`/courses/modules/${moduleId}`, {
      method: 'DELETE',
    }),
  // Lessons
  addLesson: (moduleId: string, data: any) =>
    fetchWithAuth(`/courses/modules/${moduleId}/lessons`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateLesson: (lessonId: string, data: any) =>
    fetchWithAuth(`/courses/lessons/${lessonId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteLesson: (lessonId: string) =>
    fetchWithAuth(`/courses/lessons/${lessonId}`, {
      method: 'DELETE',
    }),
  // Resources
  addResource: (data: any) =>
    fetchWithAuth('/courses/resources', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  deleteResource: (resourceId: string) =>
    fetchWithAuth(`/courses/resources/${resourceId}`, {
      method: 'DELETE',
    }),
  // Course Access (admin)
  getAccess: (courseId: string) =>
    fetchWithAuth(`/courses/${courseId}/access`),
  assignUser: (courseId: string, userId: string) =>
    fetchWithAuth(`/courses/${courseId}/assign`, {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),
  refundAccess: (courseId: string, accessId: string) =>
    fetchWithAuth(`/courses/${courseId}/access/${accessId}/refund`, { method: 'POST' }),
  removeAccess: (courseId: string, accessId: string) =>
    fetchWithAuth(`/courses/${courseId}/access/${accessId}`, {
      method: 'DELETE',
    }),
  updateProgress: (accessId: string, lessonId: string, completed: boolean) =>
    fetchWithAuth(`/courses/access/${accessId}/progress`, {
      method: 'PATCH',
      body: JSON.stringify({ lessonId, completed }),
    }),
};

// Settings API
export const settingsApi = {
  get: () => fetchWithAuth('/settings'),
  update: (data: any) =>
    fetchWithAuth('/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  getPublic: () => fetchWithAuth('/settings/public'),
  init: () =>
    fetchWithAuth('/settings/init', {
      method: 'POST',
    }),
};

// Academia Digital (Ingenio Millonario): super admin, capacitadores y alumnos
const json = (method: string, body?: unknown): RequestInit => ({ method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
const qs = (params?: Record<string, string | number | undefined>) => {
  const q = new URLSearchParams();
  Object.entries(params ?? {}).forEach(([k, v]) => v !== undefined && v !== '' && q.set(k, String(v)));
  const s = q.toString();
  return s ? `?${s}` : '';
};
export const academyApi = {
  admin: {
    meta: () => fetchWithAuth('/academy/admin/meta'),
    dashboard: () => fetchWithAuth('/academy/admin/dashboard'),
    searchUsers: (q: string) => fetchWithAuth(`/academy/admin/users/search${qs({ q })}`),
    staff: () => fetchWithAuth('/academy/admin/staff'),
    createStaff: (data: Record<string, unknown>) => fetchWithAuth('/academy/admin/staff', json('POST', data)),
    updateStaff: (id: string, data: Record<string, unknown>) => fetchWithAuth(`/academy/admin/staff/${id}`, json('PUT', data)),
    removeStaff: (id: string) => fetchWithAuth(`/academy/admin/staff/${id}`, json('DELETE')),
    classrooms: () => fetchWithAuth('/academy/admin/classrooms'),
    classroom: (id: string) => fetchWithAuth(`/academy/admin/classrooms/${id}`),
    createClassroom: (data: Record<string, unknown>) => fetchWithAuth('/academy/admin/classrooms', json('POST', data)),
    updateClassroom: (id: string, data: Record<string, unknown>) => fetchWithAuth(`/academy/admin/classrooms/${id}`, json('PUT', data)),
    deleteClassroom: (id: string) => fetchWithAuth(`/academy/admin/classrooms/${id}`, json('DELETE')),
    regenerateCode: (id: string) => fetchWithAuth(`/academy/admin/classrooms/${id}/code`, json('POST', {})),
    assignStaff: (id: string, data: { userId: string; role: string; reservedSeat?: boolean }) => fetchWithAuth(`/academy/admin/classrooms/${id}/staff`, json('POST', data)),
    unassignStaff: (id: string, userId: string) => fetchWithAuth(`/academy/admin/classrooms/${id}/staff/${userId}`, json('DELETE')),
    enroll: (id: string, data: { userId: string; ignoreCapacity?: boolean }) => fetchWithAuth(`/academy/admin/classrooms/${id}/enrollments`, json('POST', data)),
    enrollmentAction: (enrollmentId: string, data: { action: string; amount?: number; ignoreCapacity?: boolean }) =>
      fetchWithAuth(`/academy/admin/enrollments/${enrollmentId}`, json('PATCH', data)),
    sessions: (params?: { from?: string; to?: string }) => fetchWithAuth(`/academy/admin/sessions${qs(params)}`),
    createSession: (classroomId: string, data: Record<string, unknown>) => fetchWithAuth(`/academy/admin/classrooms/${classroomId}/sessions`, json('POST', data)),
    updateSession: (id: string, data: Record<string, unknown>) => fetchWithAuth(`/academy/admin/sessions/${id}`, json('PUT', data)),
    cancelSession: (id: string) => fetchWithAuth(`/academy/admin/sessions/${id}`, json('DELETE')),
    plans: () => fetchWithAuth('/academy/admin/plans'),
    createPlan: (data: Record<string, unknown>) => fetchWithAuth('/academy/admin/plans', json('POST', data)),
    updatePlan: (id: string, data: Record<string, unknown>) => fetchWithAuth(`/academy/admin/plans/${id}`, json('PUT', data)),
    deletePlan: (id: string) => fetchWithAuth(`/academy/admin/plans/${id}`, json('DELETE')),
    memberships: (status?: string) => fetchWithAuth(`/academy/admin/memberships${qs({ status })}`),
    membershipAction: (id: string, data: { action: string; amount?: number; days?: number; notes?: string }) => fetchWithAuth(`/academy/admin/memberships/${id}`, json('PATCH', data)),
    grantMembership: (data: { userId: string; planId: string }) => fetchWithAuth('/academy/admin/memberships', json('POST', data)),
    students: (q?: string) => fetchWithAuth(`/academy/admin/students${qs({ q })}`),
    setGraduate: (userId: string, graduated: boolean) => fetchWithAuth(`/academy/admin/graduates/${userId}`, json('PATCH', { graduated })),
    settings: () => fetchWithAuth('/academy/admin/settings'),
    updateSettings: (data: Record<string, unknown>) => fetchWithAuth('/academy/admin/settings', json('PUT', data)),
    audit: (limit = 200) => fetchWithAuth(`/academy/admin/audit${qs({ limit })}`),
  },
  staff: {
    me: () => fetchWithAuth('/academy/staff/me'),
    dashboard: () => fetchWithAuth('/academy/staff/dashboard'),
    classrooms: () => fetchWithAuth('/academy/staff/classrooms'),
    classroom: (id: string) => fetchWithAuth(`/academy/staff/classrooms/${id}`),
    calendar: (params?: { from?: string; to?: string }) => fetchWithAuth(`/academy/staff/calendar${qs(params)}`),
    createSession: (classroomId: string, data: Record<string, unknown>) => fetchWithAuth(`/academy/staff/classrooms/${classroomId}/sessions`, json('POST', data)),
    updateSession: (id: string, data: Record<string, unknown>) => fetchWithAuth(`/academy/staff/sessions/${id}`, json('PUT', data)),
    cancelSession: (id: string) => fetchWithAuth(`/academy/staff/sessions/${id}`, json('DELETE')),
    regenerateCode: (id: string) => fetchWithAuth(`/academy/staff/classrooms/${id}/code`, json('POST', {})),
    enrollmentAction: (enrollmentId: string, data: { action: 'admit' | 'reject'; ignoreCapacity?: boolean }) =>
      fetchWithAuth(`/academy/staff/enrollments/${enrollmentId}`, json('POST', data)),
  },
  library: {
    status: () => fetchWithAuth('/academy/library/status'),
    list: (classroomId?: string | null) => fetchWithAuth(`/academy/library${qs({ classroomId: classroomId ?? 'general' })}`),
    requestUpload: (data: { classroomId?: string | null; filename: string; mimeType: string; size: number }) => fetchWithAuth('/academy/library/uploads', json('POST', data)),
    create: (data: Record<string, unknown>) => fetchWithAuth('/academy/library', json('POST', data)),
    open: (id: string, download = false) => fetchWithAuth(`/academy/library/${id}/open${download ? '?download=1' : ''}`),
    update: (id: string, data: Record<string, unknown>) => fetchWithAuth(`/academy/library/${id}`, json('PATCH', data)),
    replaceFile: (id: string, key: string) => fetchWithAuth(`/academy/library/${id}/file`, json('PUT', { key })),
    remove: (id: string) => fetchWithAuth(`/academy/library/${id}`, json('DELETE')),
  },
  chat: {
    messages: (classroomId: string, channel: string, before?: string) => fetchWithAuth(`/academy/chat/classrooms/${classroomId}/messages${qs({ channel, before })}`),
    send: (classroomId: string, data: {
      channel: string; body: string; image?: string | null; replyToId?: string | null;
      attachment?: { key: string; name: string; mimeType: string; duration?: number; voice?: boolean } | null;
    }) => fetchWithAuth(`/academy/chat/classrooms/${classroomId}/messages`, json('POST', data)),
    requestUpload: (classroomId: string, data: { channel: string; filename: string; mimeType: string; size: number }) =>
      fetchWithAuth(`/academy/chat/classrooms/${classroomId}/uploads`, json('POST', data)),
    react: (id: string, emoji: string) => fetchWithAuth(`/academy/chat/messages/${id}/react`, json('POST', { emoji })),
    edit: (id: string, body: string) => fetchWithAuth(`/academy/chat/messages/${id}`, json('PATCH', { body })),
    remove: (id: string) => fetchWithAuth(`/academy/chat/messages/${id}`, json('DELETE')),
    pin: (id: string) => fetchWithAuth(`/academy/chat/messages/${id}/pin`, json('POST', {})),
    answered: (id: string) => fetchWithAuth(`/academy/chat/messages/${id}/answered`, json('POST', {})),
    report: (id: string, reason: string) => fetchWithAuth(`/academy/chat/messages/${id}/report`, json('POST', { reason })),
    reports: () => fetchWithAuth('/academy/chat/reports'),
    resolveReport: (id: string, action: 'hide' | 'dismiss') => fetchWithAuth(`/academy/chat/reports/${id}`, json('PATCH', { action })),
  },
  // Historial de clases del aula (admin y equipo): filtros, páginas de 15, reporte por clase y eliminar
  sessions: {
    history: (classroomId: string, params: { status?: string; q?: string; from?: string; to?: string; page?: number; pageSize?: number; export?: boolean }) =>
      fetchWithAuth(`/academy/sessions/classroom/${classroomId}${qs({ ...params, page: params.page ? String(params.page) : undefined, pageSize: params.pageSize ? String(params.pageSize) : undefined, export: params.export ? '1' : undefined })}`),
    report: (id: string) => fetchWithAuth(`/academy/sessions/${id}/report`),
    remove: (id: string) => fetchWithAuth(`/academy/sessions/${id}`, json('DELETE')),
  },
  // Pedidos para entrar con el enlace (admin o capacitador con permiso; también desde la clase en vivo)
  requests: {
    list: (classroomId: string) => fetchWithAuth(`/academy/classrooms/${classroomId}/requests`),
    resolve: (classroomId: string, enrollmentId: string, data: { action: 'admit' | 'reject'; ignoreCapacity?: boolean }) =>
      fetchWithAuth(`/academy/classrooms/${classroomId}/requests/${enrollmentId}`, json('POST', data)),
  },
  live: {
    status: () => fetchWithAuth('/academy/live/status'),
    join: (sessionId: string) => fetchWithAuth(`/academy/live/sessions/${sessionId}/join`, json('POST', {})),
    leave: (sessionId: string) => fetchWithAuth(`/academy/live/sessions/${sessionId}/leave`, json('POST', {})),
    end: (sessionId: string) => fetchWithAuth(`/academy/live/sessions/${sessionId}/end`, json('POST', {})),
    occupancy: (sessionId: string) => fetchWithAuth(`/academy/live/sessions/${sessionId}/occupancy`),
    attendance: (sessionId: string) => fetchWithAuth(`/academy/live/sessions/${sessionId}/attendance`),
    moderate: (sessionId: string, identity: string, action: 'mute' | 'remove') =>
      fetchWithAuth(`/academy/live/sessions/${sessionId}/participants/${identity}/${action}`, json('POST', {})),
  },
  student: {
    home: () => fetchWithAuth('/academy/me'),
    calendar: () => fetchWithAuth('/academy/calendar'),
    plans: () => fetchWithAuth('/academy/plans'),
    myMemberships: () => fetchWithAuth('/academy/memberships/me'),
    subscribe: (data: { planId: string; method: 'WALLET' | 'BANK_TRANSFER'; receipt?: string }) => fetchWithAuth('/academy/memberships', json('POST', data)),
    catalog: () => fetchWithAuth('/academy/catalog'),
    classroom: (id: string) => fetchWithAuth(`/academy/classrooms/${id}`),
    join: (id: string, data: { method?: 'WALLET' | 'BANK_TRANSFER'; receipt?: string } = {}) => fetchWithAuth(`/academy/classrooms/${id}/join`, json('POST', data)),
    leave: (id: string) => fetchWithAuth(`/academy/classrooms/${id}/leave`, json('POST', {})),
    byCode: (code: string) => fetchWithAuth(`/academy/code/${encodeURIComponent(code)}`),
    requestByCode: (code: string) => fetchWithAuth(`/academy/code/${encodeURIComponent(code)}/request`, json('POST', {})),
  },
};

// Finances API
// Ingenio: cuentas (efectivo, caja de ahorro, cuenta corriente, billetera, tarjeta), transferencias y ajustes
export const financeAccountsApi = {
  getOverview: () => fetchWithAuth('/finance-accounts'),
  getDetail: (id: string, params?: { month?: number; year?: number }) => {
    const q = new URLSearchParams();
    if (params?.month) q.set('month', String(params.month));
    if (params?.year) q.set('year', String(params.year));
    const qs = q.toString();
    return fetchWithAuth(`/finance-accounts/${id}${qs ? `?${qs}` : ''}`);
  },
  create: (data: Record<string, unknown>) =>
    fetchWithAuth('/finance-accounts', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: Record<string, unknown>) =>
    fetchWithAuth(`/finance-accounts/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  remove: (id: string) => fetchWithAuth(`/finance-accounts/${id}`, { method: 'DELETE' }),
  transfer: (data: { fromAccountId: string; toAccountId: string; amount: number; date?: string; description?: string }) =>
    fetchWithAuth('/finance-accounts/transfer', { method: 'POST', body: JSON.stringify(data) }),
  adjust: (id: string, data: { actualBalance: number; date?: string; description?: string }) =>
    fetchWithAuth(`/finance-accounts/${id}/adjust`, { method: 'POST', body: JSON.stringify(data) }),
  removeMovement: (id: string) => fetchWithAuth(`/finance-accounts/movements/${id}`, { method: 'DELETE' }),
};

export const financesApi = {
  getAll: (params?: { month?: number; year?: number; type?: string; startDate?: string; endDate?: string; query?: string }) => {
    const searchParams = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined) searchParams.set(key, String(value));
      });
    }
    const queryString = searchParams.toString();
    return fetchWithAuth(`/finances${queryString ? `?${queryString}` : ''}`);
  },
  getSummary: () => fetchWithAuth('/finances/summary'),
  create: (data: any) =>
    fetchWithAuth('/finances', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getCategories: () => fetchWithAuth('/finances/categories'),
  createCategory: (data: any) =>
    fetchWithAuth('/finances/categories', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getBudget: (month?: number, year?: number) => {
    const params = new URLSearchParams();
    if (month !== undefined) params.set('month', String(month));
    if (year !== undefined) params.set('year', String(year));
    const query = params.toString();
    return fetchWithAuth(`/finances/budget${query ? `?${query}` : ''}`);
  },
  createBudget: (data: any) =>
    fetchWithAuth('/finances/budget', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  createBudgetItem: (data: any) =>
    fetchWithAuth('/finances/budget/items', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getBudgetItems: (month: number, year: number, filters: any = {}) => {
    const params = new URLSearchParams({
      month: month.toString(),
      year: year.toString(),
      ...Object.fromEntries(Object.entries(filters).filter(([_, v]) => v != null))
    });
    return fetchWithAuth(`/finances/budget/items?${params.toString()}`);
  },
  deleteBudgetItem: (id: string) =>
    fetchWithAuth(`/finances/budget/items/${id}`, {
      method: 'DELETE',
    }),
  updateBudgetItem: (id: string, data: any) =>
    fetchWithAuth(`/finances/budget/items/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  logBudgetItemProgress: (id: string, amount: number) =>
    fetchWithAuth(`/finances/budget/items/${id}/log`, {
      method: 'POST',
      body: JSON.stringify({ amount }),
    }),
  reactivateBudgetItem: (id: string, durationMonths: number) =>
    fetchWithAuth(`/finances/budget/items/${id}/reactivate`, {
      method: 'POST',
      body: JSON.stringify({ durationMonths }),
    }),
  update: (id: string, data: any) =>
    fetchWithAuth(`/finances/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    fetchWithAuth(`/finances/${id}`, {
      method: 'DELETE',
    }),
};

// Reports API (superadmin)
export const reportsApi = {
  getFinancial: (params?: {
    startDate?: string;
    endDate?: string;
    type?: string;
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) => {
    const query = new URLSearchParams();
    if (params?.startDate) query.set('startDate', params.startDate);
    if (params?.endDate) query.set('endDate', params.endDate);
    if (params?.type) query.set('type', params.type);
    if (params?.status) query.set('status', params.status);
    if (params?.search) query.set('search', params.search);
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    const qs = query.toString();
    return fetchWithAuth(`/reports/financial${qs ? `?${qs}` : ''}`);
  },
  getSellerStats: () => fetchWithAuth('/reports/seller-stats'),
  getClientStats: () => fetchWithAuth('/reports/client-stats'),
  getAdminStats: () => fetchWithAuth('/reports/admin-stats'),
  exportCSV: (params?: {
    startDate?: string;
    endDate?: string;
    type?: string;
    status?: string;
    search?: string;
  }) => {
    const query = new URLSearchParams();
    if (params?.startDate) query.set('startDate', params.startDate);
    if (params?.endDate) query.set('endDate', params.endDate);
    if (params?.type) query.set('type', params.type);
    if (params?.status) query.set('status', params.status);
    if (params?.search) query.set('search', params.search);
    const qs = query.toString();
    const token = getToken();
    return fetch(`${API_URL}/reports/financial/export${qs ? `?${qs}` : ''}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }).then(async (res) => {
      if (!res.ok) throw new Error('Error al exportar');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `reporte-financiero-${new Date().toISOString().split('T')[0]}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });
  },
};

// Stores API (public marketplace)
export const storesApi = {
  getAll: () => fetchWithAuth('/stores'),
  getBySlug: (slug: string) => fetchWithAuth(`/stores/${slug}`),
};

// Ingenio Millonario API
export const ingenioApi = {
  // Setup
  setup: () => fetchWithAuth('/ingenio/setup', { method: 'POST' }),
  
  // Stats
  getStats: () => fetchWithAuth('/ingenio/stats'),
  
  // Stages
  getStages: () => fetchWithAuth('/ingenio/stages'),
  createStage: (data: any) => fetchWithAuth('/ingenio/stages', { method: 'POST', body: JSON.stringify(data) }),
  updateStage: (id: string, data: any) => fetchWithAuth(`/ingenio/stages/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteStage: (id: string) => fetchWithAuth(`/ingenio/stages/${id}`, { method: 'DELETE' }),
  
  // Segments
  getSegments: (stageId: string) => fetchWithAuth(`/ingenio/segments/${stageId}`),
  createSegment: (data: any) => fetchWithAuth('/ingenio/segments', { method: 'POST', body: JSON.stringify(data) }),
  updateSegment: (id: string, data: any) => fetchWithAuth(`/ingenio/segments/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteSegment: (id: string) => fetchWithAuth(`/ingenio/segments/${id}`, { method: 'DELETE' }),
  
  // Students
  getStudents: () => fetchWithAuth('/ingenio/students'),
  getMyStudentProfile: () => fetchWithAuth('/ingenio/students/me'),
  registerAsStudent: (data: any) => fetchWithAuth('/ingenio/students/register', { method: 'POST', body: JSON.stringify(data) }),
  updateStudentProfile: (data: any) => fetchWithAuth('/ingenio/students/me', { method: 'PUT', body: JSON.stringify(data) }),
  
  // Public
  getPublicWheel: (stageName: string) => fetch(`/api/ingenio/public/wheel/${stageName}`).then(r => r.json()),

  // Subscription
  getConfig: () => fetchWithAuth('/ingenio/config'),
  subscribe: (data: { installments: number; paymentMethod: 'WALLET' | 'BANK_TRANSFER', receiptUrl?: string }) => 
    fetchWithAuth('/ingenio/subscribe', { method: 'POST', body: JSON.stringify(data) }),
  getMySubscription: () => fetchWithAuth('/ingenio/me'),
  
  // Admin Subscriptions
  getAllSubscriptions: () => fetchWithAuth('/ingenio/admin/subscriptions'),
  approveSubscription: (id: string, amountPaid: number) => fetchWithAuth(`/ingenio/admin/subscriptions/${id}/approve`, { method: 'PUT', body: JSON.stringify({ amountPaid }) }),
  revokeSubscription: (id: string) => fetchWithAuth(`/ingenio/admin/subscriptions/${id}/revoke`, { method: 'PUT' }),
  deleteSubscription: (id: string) => fetchWithAuth(`/ingenio/admin/subscriptions/${id}`, { method: 'DELETE' }),

  // Materials
  getMaterials: () => fetchWithAuth('/ingenio/materials'),
  createMaterial: (data: any) => fetchWithAuth('/ingenio/materials', { method: 'POST', body: JSON.stringify(data) }),
  updateMaterial: (id: string, data: any) => fetchWithAuth(`/ingenio/materials/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteMaterial: (id: string) => fetchWithAuth(`/ingenio/materials/${id}`, { method: 'DELETE' }),
};

// General API for uploads etc
// Reviews API
export const reviewsApi = {
  getByStore: (storeId: string) => fetchWithAuth(`/reviews/store/${storeId}`),
  create: (data: { storeId?: string; productId?: string; rating: number; comment: string }) =>
    fetchWithAuth('/reviews', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

export const uploadApi = {
  uploadFile: async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    const token = getToken();
    
    const response = await fetch('/api/upload', {
      method: 'POST',
      headers: token ? { 'Authorization': `Bearer ${token}` } : {},
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Upload failed' }));
      throw new Error(error.details || error.error || 'Error al subir el archivo');
    }

    return response.json();
  }
};

export const sellerSubscriptionsApi = {
  getMySubscription: () => fetchWithAuth('/seller-subscriptions/my-subscription'),
  subscribe: (data: { planId: string, paymentMethod: string, receiptUrl?: string, billingCycle: string }) =>
    fetchWithAuth('/seller-subscriptions/subscribe', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getAll: () => fetchWithAuth('/seller-subscriptions/all'),
  approve: (id: string, amountPaid: number) =>
    fetchWithAuth(`/seller-subscriptions/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ amountPaid }),
    }),
  revoke: (id: string) =>
    fetchWithAuth(`/seller-subscriptions/${id}/revoke`, {
      method: 'POST',
    }),
  delete: (id: string) =>
    fetchWithAuth(`/seller-subscriptions/${id}`, {
      method: 'DELETE',
    }),
};

export default {
  auth: authApi,
  users: usersApi,
  products: productsApi,
  orders: ordersApi,
  wallet: walletApi,
  credits: creditsApi,
  notifications: notificationsApi,
  suppliers: suppliersApi,
  customers: customersApi,
  purchases: purchasesApi,
  courses: coursesApi,
  settings: settingsApi,
  finances: financesApi,
  management: managementApi,
  reports: reportsApi,
  plans: plansApi,
  sellerSubscriptions: sellerSubscriptionsApi,
};

// Programa de afiliados (comisión de afiliado; no confundir con la comisión de plataforma)
export const affiliatesApi = {
  getProgram: () => fetchWithAuth('/affiliates/program'),
  track: (data: { code: string; visitorId: string; productSlug?: string; storeSlug?: string; courseSlug?: string }) =>
    fetchWithAuth('/affiliates/track', { method: 'POST', body: JSON.stringify(data) }),
  getMe: () => fetchWithAuth('/affiliates/me'),
  join: (visitorId?: string) =>
    fetchWithAuth('/affiliates/join', { method: 'POST', body: JSON.stringify({ acceptTerms: true, visitorId }) }),
  claimVisitor: (visitorId: string) =>
    fetchWithAuth('/affiliates/claim-visitor', { method: 'POST', body: JSON.stringify({ visitorId }) }),
  createLink: (data: { productId?: string; storeSlug?: string }) =>
    fetchWithAuth('/affiliates/links', { method: 'POST', body: JSON.stringify(data) }),
  getLinks: () => fetchWithAuth('/affiliates/links'),
  explore: (search?: string) => fetchWithAuth(`/affiliates/explore${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  getCommissions: () => fetchWithAuth('/affiliates/commissions'),
  getCourses: () => fetchWithAuth('/affiliates/courses'),
  managerMe: () => fetchWithAuth('/affiliates/manager/me'),
  adminGetManagers: () => fetchWithAuth('/affiliates/admin/managers'),
  adminCreateManager: (data: { email: string; rate?: number; maxStores?: number }) =>
    fetchWithAuth('/affiliates/admin/managers', { method: 'POST', body: JSON.stringify(data) }),
  adminUpdateManager: (id: string, data: { status?: 'active' | 'suspended'; rate?: number; maxStores?: number }) =>
    fetchWithAuth(`/affiliates/admin/managers/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  adminAssignStore: (id: string, sellerId: string) =>
    fetchWithAuth(`/affiliates/admin/managers/${id}/stores`, { method: 'POST', body: JSON.stringify({ sellerId }) }),
  adminUnassignStore: (id: string, sellerId: string) =>
    fetchWithAuth(`/affiliates/admin/managers/${id}/stores/${sellerId}`, { method: 'DELETE' }),
  requestTutor: (courseId: string) => fetchWithAuth(`/affiliates/courses/${courseId}/tutor-request`, { method: 'POST' }),
  getStats: (days = 30) => fetchWithAuth(`/affiliates/stats?days=${days}`),

  // Vendedor
  getSellerSettings: () => fetchWithAuth('/affiliates/seller/settings'),
  updateSellerSettings: (data: { affiliateEnabled?: boolean; affiliateDefaultRate?: number | null; affiliateAllProducts?: boolean }) =>
    fetchWithAuth('/affiliates/seller/settings', { method: 'PUT', body: JSON.stringify(data) }),
  getSellerReport: () => fetchWithAuth('/affiliates/seller/report'),

  // Super admin
  adminGetAffiliates: () => fetchWithAuth('/affiliates/admin/affiliates'),
  adminSetAffiliateStatus: (id: string, status: 'pending' | 'active' | 'suspended') =>
    fetchWithAuth(`/affiliates/admin/affiliates/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  adminGetCourses: () => fetchWithAuth('/affiliates/admin/courses'),
  adminGetTutors: () => fetchWithAuth('/affiliates/admin/tutors'),
  adminSetTutorStatus: (id: string, status: 'pending' | 'active' | 'suspended') =>
    fetchWithAuth(`/affiliates/admin/tutors/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  adminGetAudit: () => fetchWithAuth('/affiliates/admin/audit'),
  adminUpdateCourse: (id: string, data: { affiliateEnabled?: boolean; affiliateRate?: number | null; tutorEnabled?: boolean; tutorRate?: number | null }) =>
    fetchWithAuth(`/affiliates/admin/courses/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  adminGetCommissions: (status?: string) => fetchWithAuth(`/affiliates/admin/commissions${status ? `?status=${status}` : ''}`),
  adminApproveCommissions: (ids: string[]) =>
    fetchWithAuth('/affiliates/admin/commissions/approve', { method: 'POST', body: JSON.stringify({ ids }) }),
  adminCancelCommissions: (ids: string[], reason?: string) =>
    fetchWithAuth('/affiliates/admin/commissions/cancel', { method: 'POST', body: JSON.stringify({ ids, reason }) }),
  adminReleaseNow: () => fetchWithAuth('/affiliates/admin/release-now', { method: 'POST' }),
  adminGetPayouts: () => fetchWithAuth('/affiliates/admin/payouts'),
  adminExportPayouts: async () => {
    const token = getToken();
    const response = await fetch(`${API_URL}/affiliates/admin/payouts/export`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) throw new Error('No se pudo exportar');
    return response.blob();
  },
  adminGetReports: (days = 30) => fetchWithAuth(`/affiliates/admin/reports?days=${days}`),
  adminGetStores: () => fetchWithAuth('/affiliates/admin/stores'),
  adminBlockStore: (id: string, affiliateBlocked: boolean) =>
    fetchWithAuth(`/affiliates/admin/stores/${id}`, { method: 'PATCH', body: JSON.stringify({ affiliateBlocked }) }),
  adminBlockProduct: (id: string, affiliateBlocked: boolean) =>
    fetchWithAuth(`/affiliates/admin/products/${id}`, { method: 'PATCH', body: JSON.stringify({ affiliateBlocked }) }),
  adminGetConfig: () => fetchWithAuth('/affiliates/admin/config'),
  adminUpdateConfig: (data: Record<string, unknown>) =>
    fetchWithAuth('/affiliates/admin/config', { method: 'PUT', body: JSON.stringify(data) }),
};
