import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Save, Globe, Shield, Bell, Wrench, RefreshCw, Mail, Phone, MapPin, BookOpen, ArrowRight, Lock, Eye, EyeOff, Store, Percent } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { toast } from 'sonner';
import { useAuthStore } from '@/stores';
import { settingsApi } from '@/lib/api';
import { useSettingsStore } from '@/stores/settingsStore';

interface SystemSetting {
    id: string;
    key: string;
    value: string;
    group: string;
    description: string | null;
    isPublic: boolean;
}

export default function AdminSettings() {
    const navigate = useNavigate();
    const [settings, setSettings] = useState<SystemSetting[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const { isAuthenticated } = useAuthStore();
    const { fetchSettings: refreshPublicSettings } = useSettingsStore();

    useEffect(() => {
        fetchSettings();
    }, []);

    const fetchSettings = async () => {
        try {
            const data = await settingsApi.get();
            setSettings(data);
        } catch (error) {
            console.error('Error al cargar configuración:', error);
            toast.error(error instanceof Error ? error.message : 'Error al cargar configuración');
        } finally {
            setLoading(false);
        }
    };

    const getSettingValue = (key: string, defaultValue: string = '') => {
        const setting = settings.find(s => s.key === key);
        return setting ? setting.value : defaultValue;
    };

    const updateLocalSetting = (key: string, value: string, group: string = 'general', isPublic: boolean = false) => {
        setSettings(prev => {
            const existingIndex = prev.findIndex(s => s.key === key);
            if (existingIndex >= 0) {
                const newSettings = [...prev];
                newSettings[existingIndex] = { ...newSettings[existingIndex], value };
                return newSettings;
            } else {
                return [...prev, { id: 'temp-' + key, key, value, group, description: '', isPublic }];
            }
        });
    };

    const handleSave = async () => {
        try {
            setSaving(true);
            await settingsApi.update({ settings });
            toast.success('Configuración guardada exitosamente');
            await fetchSettings();
            await refreshPublicSettings(); // Update global store
        } catch (error) {
            console.error('Error al guardar configuración:', error);
            toast.error(error instanceof Error ? error.message : 'Error al guardar configuración');
        } finally {
            setSaving(false);
        }
    };

    const initializeDefaults = async () => {
        try {
            setLoading(true);
            await settingsApi.init();
            toast.success('Valores por defecto inicializados');
            await fetchSettings();
            await refreshPublicSettings();
        } catch (err) {
            toast.error('Error al inicializar');
        } finally {
            setLoading(false);
        }
    };

    const rateExample = Number(getSettingValue('credit_interest_rate', '0')) || 3;

    if (loading) return (
        <div className="flex items-center justify-center p-20">
            <RefreshCw className="w-8 h-8 animate-spin text-blue-500" />
            <span className="ml-2 font-medium">Cargando configuración...</span>
        </div>
    );

    return (
        <div className="space-y-6 max-w-5xl mx-auto pb-10">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Configuración del Sistema</h1>
                    <p className="text-gray-500 dark:text-gray-400">Gestiona la configuración global de la plataforma</p>
                </div>
                <div className="flex gap-2">
                    {settings.length === 0 && (
                        <Button variant="outline" onClick={initializeDefaults}>
                            <RefreshCw className="w-4 h-4 mr-2" />
                            Inicializar Valores
                        </Button>
                    )}
                    <Button onClick={handleSave} disabled={saving} className="bg-blue-600 hover:bg-blue-700">
                        <Save className="w-4 h-4 mr-2" />
                        {saving ? 'Guardando...' : 'Guardar Cambios'}
                    </Button>
                </div>
            </div>

            <Tabs defaultValue="general" className="w-full">
                <TabsList className="grid w-full grid-cols-2 md:grid-cols-5 lg:w-[700px]">
                    <TabsTrigger value="general">General</TabsTrigger>
                    <TabsTrigger value="contact">Contacto</TabsTrigger>
                    <TabsTrigger value="security">Seguridad</TabsTrigger>
                    <TabsTrigger value="maintenance">Mantenimiento</TabsTrigger>
                    <TabsTrigger value="manual">Manual</TabsTrigger>
                </TabsList>

                {/* General Settings */}
                <TabsContent value="general">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <Globe className="w-5 h-5 text-blue-500" />
                                Información Básica
                            </CardTitle>
                            <CardDescription>
                                Configuración visible públicamente como nombre y descripción del sitio.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="grid gap-2">
                                <Label htmlFor="site_name">Nombre del Sistema</Label>
                                <Input
                                    id="site_name"
                                    value={getSettingValue('site_name', 'Oscorp System')}
                                    onChange={(e) => updateLocalSetting('site_name', e.target.value, 'general', true)}
                                    placeholder="Ej: Oscorp System"
                                />
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor="site_description">Descripción</Label>
                                <Textarea
                                    id="site_description"
                                    value={getSettingValue('site_description')}
                                    onChange={(e) => updateLocalSetting('site_description', e.target.value, 'general', true)}
                                    placeholder="Breve descripción del sistema..."
                                />
                            </div>
                            <div className="grid gap-2 pt-4 border-t">
                                <Label htmlFor="ingenio_price">Costo Acceso Ingenio Millonario (Gs)</Label>
                                <Input
                                    id="ingenio_price"
                                    type="text"
                                    value={(() => {
                                        const val = getSettingValue('ingenio_price', '700000');
                                        const num = parseInt(val, 10);
                                        return isNaN(num) ? '' : num.toLocaleString('es-PY');
                                    })()}
                                    onChange={(e) => {
                                        const rawValue = e.target.value.replace(/\D/g, '');
                                        updateLocalSetting('ingenio_price', rawValue, 'general', true);
                                    }}
                                    placeholder="700.000"
                                />
                                <p className="text-xs text-muted-foreground">Define el costo total que verán los usuarios al solicitar acceso.</p>
                            </div>
                            <div className="grid gap-2 pt-4">
                                <Label htmlFor="ingenio_max_installments">Máximo de Cuotas Permitidas</Label>
                                <Select
                                    value={getSettingValue('ingenio_max_installments', '3')}
                                    onValueChange={(value) => updateLocalSetting('ingenio_max_installments', value, 'general', true)}
                                >
                                    <SelectTrigger id="ingenio_max_installments">
                                        <SelectValue placeholder="Seleccionar cuotas" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="1">Pago Único</SelectItem>
                                        <SelectItem value="2">Hasta 2 Cuotas</SelectItem>
                                        <SelectItem value="3">Hasta 3 Cuotas</SelectItem>
                                        <SelectItem value="4">Hasta 4 Cuotas</SelectItem>
                                        <SelectItem value="5">Hasta 5 Cuotas</SelectItem>
                                        <SelectItem value="6">Hasta 6 Cuotas</SelectItem>
                                        <SelectItem value="10">Hasta 10 Cuotas</SelectItem>
                                        <SelectItem value="12">Hasta 12 Cuotas</SelectItem>
                                    </SelectContent>
                                </Select>
                                <p className="text-xs text-muted-foreground">Define el plan de financiamiento máximo disponible para los clientes.</p>
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="mt-6">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <Store className="w-5 h-5 text-emerald-500" />
                                Prueba gratis para tiendas
                            </CardTitle>
                            <CardDescription>
                                Días que cada vendedor nuevo puede usar su tienda gratis al registrarse: panel, carga de productos, POS y venta online.
                                Al terminar queda bloqueado hasta elegir un plan. A una tienda puntual podés darle o extender días desde Tiendas → "Dar días de prueba".
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <Label htmlFor="seller_trial_days">Días de prueba gratis</Label>
                            <div className="flex flex-wrap items-center gap-2">
                                <Input
                                    id="seller_trial_days"
                                    type="number"
                                    inputMode="numeric"
                                    min={0}
                                    max={365}
                                    className="w-28"
                                    value={getSettingValue('seller_trial_days', '0')}
                                    onChange={(e) => {
                                        const n = Math.min(365, Math.max(0, parseInt(e.target.value.replace(/\D/g, '') || '0', 10)));
                                        updateLocalSetting('seller_trial_days', String(n), 'general', true);
                                    }}
                                />
                                {['0', '3', '7', '15', '30'].map((d) => (
                                    <Button
                                        key={d}
                                        type="button"
                                        size="sm"
                                        variant={getSettingValue('seller_trial_days', '0') === d ? 'default' : 'outline'}
                                        onClick={() => updateLocalSetting('seller_trial_days', d, 'general', true)}
                                    >
                                        {d === '0' ? 'Sin prueba' : `${d} días`}
                                    </Button>
                                ))}
                            </div>
                            <p className="text-xs text-muted-foreground">
                                0 = sin prueba (el vendedor nuevo queda bloqueado hasta tener plan). Aplica solo a registros nuevos; no cambia las tiendas existentes. Recordá guardar los cambios.
                            </p>
                        </CardContent>
                    </Card>

                    <Card className="mt-6">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <Percent className="w-5 h-5 text-blue-500" />
                                Interés de los créditos
                            </CardTitle>
                            <CardDescription>
                                Se aplica a las solicitudes nuevas o editadas. No cambia los créditos ya aprobados.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <Label htmlFor="credit_interest_rate">Interés mensual (%)</Label>
                            <Input
                                id="credit_interest_rate"
                                type="number"
                                inputMode="decimal"
                                min={0}
                                max={100}
                                step="0.1"
                                className="w-28"
                                value={getSettingValue('credit_interest_rate', '0')}
                                onChange={(e) => {
                                    const v = e.target.value;
                                    updateLocalSetting('credit_interest_rate', v === '' ? '' : String(Math.min(100, Math.max(0, Number(v) || 0))), 'general', true);
                                }}
                            />
                            <p className="text-xs text-muted-foreground">
                                0 = sin interés. Es interés simple por mes: con {rateExample}%, un crédito de Gs. 1.000.000 en 6 cuotas se paga Gs. {Math.round(1000000 * (1 + (rateExample * 6) / 100)).toLocaleString('es-PY')} en total. Recordá guardar los cambios.
                            </p>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Contact Settings */}
                <TabsContent value="contact">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <Phone className="w-5 h-5 text-green-500" />
                                Información de Contacto
                            </CardTitle>
                            <CardDescription>
                                Esta es la información oficial de Oscorp para contacto de soporte.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="grid gap-2">
                                <Label htmlFor="contact_email">Email de Soporte</Label>
                                <div className="relative">
                                    <Mail className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        id="contact_email"
                                        className="pl-9"
                                        placeholder="soporte@oscorp.com"
                                        value={getSettingValue('contact_email')}
                                        onChange={(e) => updateLocalSetting('contact_email', e.target.value, 'contact', true)}
                                    />
                                </div>
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor="contact_phone">Teléfono / WhatsApp</Label>
                                <div className="relative">
                                    <Phone className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        id="contact_phone"
                                        className="pl-9"
                                        placeholder="+595 900 000 000"
                                        value={getSettingValue('contact_phone')}
                                        onChange={(e) => updateLocalSetting('contact_phone', e.target.value, 'contact', true)}
                                    />
                                </div>
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor="contact_address">Dirección Física</Label>
                                <div className="relative">
                                    <MapPin className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        id="contact_address"
                                        className="pl-9"
                                        placeholder="Asunción, Paraguay"
                                        value={getSettingValue('contact_address')}
                                        onChange={(e) => updateLocalSetting('contact_address', e.target.value, 'contact', true)}
                                    />
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Security Settings */}
                <TabsContent value="security">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <Shield className="w-5 h-5 text-red-500" />
                                Seguridad y Acceso
                            </CardTitle>
                            <CardDescription>
                                Configuración de políticas de registro y seguridad del sistema.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="flex items-center justify-between space-x-2 border p-4 rounded-lg">
                                <div className="space-y-0.5">
                                    <Label className="text-base">Registro de Usuarios</Label>
                                    <p className="text-sm text-muted-foreground">
                                        Permitir que nuevos usuarios se registren en la plataforma.
                                    </p>
                                </div>
                                <Switch
                                    checked={getSettingValue('allow_registration', 'true') === 'true'}
                                    onCheckedChange={(checked) => updateLocalSetting('allow_registration', String(checked), 'security', true)}
                                />
                            </div>
                            <div className="flex items-center justify-between space-x-2 border p-4 rounded-lg">
                                <div className="space-y-0.5">
                                    <Label className="text-base">Verificación de Email</Label>
                                    <p className="text-sm text-muted-foreground">
                                        Exigir verificación de email para permitir el acceso después del registro.
                                    </p>
                                </div>
                                <Switch
                                    checked={getSettingValue('require_email_verification', 'false') === 'true'}
                                    onCheckedChange={(checked) => updateLocalSetting('require_email_verification', String(checked), 'security', true)}
                                />
                            </div>
                        </CardContent>
                    </Card>
                    <ChangePasswordCard />
                </TabsContent>

                {/* Maintenance Settings */}
                <TabsContent value="maintenance">
                    <Card className="border-red-200 dark:border-red-900 shadow-sm">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-red-600">
                                <Wrench className="w-5 h-5" />
                                Mantenimiento del Sistema
                            </CardTitle>
                            <CardDescription>
                                Controla el acceso al sistema durante tareas de mantenimiento técnico.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="flex items-center justify-between space-x-2 border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/20 p-4 rounded-lg">
                                <div className="space-y-0.5">
                                    <Label className="text-base font-semibold text-red-700 dark:text-red-400">Modo Mantenimiento</Label>
                                    <p className="text-sm text-red-600/80 dark:text-red-400/80">
                                        Cuando esté activo, solo los superadministradores podrán acceder al sistema.
                                    </p>
                                </div>
                                <Switch
                                    checked={getSettingValue('maintenance_mode', 'false') === 'true'}
                                    onCheckedChange={(checked) => updateLocalSetting('maintenance_mode', String(checked), 'maintenance', true)}
                                />
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Manual Tab */}
                <TabsContent value="manual">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <BookOpen className="w-5 h-5 text-blue-500" />
                                Manual del Sistema
                            </CardTitle>
                            <CardDescription>
                                Accede a la documentación completa e interactiva de Oscorp Platform.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4 text-left">
                            <p className="text-sm text-muted-foreground leading-relaxed">
                                El Manual del Sistema contiene guías paso a paso detalladas para usuarios, comerciantes/vendedores y administradores, además del manual de instalación técnica. Cuenta con buscador inteligente y exportación a PDF.
                            </p>
                            <div className="pt-2">
                                <Button 
                                    onClick={() => navigate('/admin/manual')}
                                    className="bg-blue-600 hover:bg-blue-700 text-white font-bold"
                                >
                                    Abrir Manual Interactivo
                                    <ArrowRight className="w-4 h-4 ml-2" />
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

            </Tabs>
        </div>
    );
}

function ChangePasswordCard() {
    const { changePassword } = useAuthStore();
    const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
    const [show, setShow] = useState(false);
    const [saving, setSaving] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.currentPassword || !form.newPassword || !form.confirmPassword) {
            toast.error('Todos los campos son obligatorios');
            return;
        }
        if (form.newPassword.length < 8 || !/[A-Za-z]/.test(form.newPassword) || !/\d/.test(form.newPassword)) {
            toast.error('La nueva contraseña debe tener al menos 8 caracteres, incluir una letra y un número');
            return;
        }
        if (form.newPassword === form.currentPassword) {
            toast.error('La nueva contraseña no puede ser igual a la actual');
            return;
        }
        if (form.newPassword !== form.confirmPassword) {
            toast.error('Las contraseñas no coinciden');
            return;
        }

        setSaving(true);
        const ok = await changePassword(form.currentPassword, form.newPassword);
        setSaving(false);
        if (ok) {
            toast.success('Contraseña actualizada correctamente');
            setForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
        } else {
            toast.error(useAuthStore.getState().error || 'Error al cambiar la contraseña');
        }
    };

    return (
        <Card className="mt-6">
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <Lock className="w-5 h-5 text-blue-500" />
                    Cambiar mi contraseña
                </CardTitle>
                <CardDescription>
                    Contraseña de acceso de esta cuenta de administrador.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <form onSubmit={handleSubmit} className="space-y-4 max-w-md">
                    <div className="space-y-2">
                        <Label htmlFor="currentPassword">Contraseña actual</Label>
                        <div className="relative">
                            <Input
                                id="currentPassword"
                                type={show ? 'text' : 'password'}
                                autoComplete="current-password"
                                value={form.currentPassword}
                                onChange={(e) => setForm({ ...form, currentPassword: e.target.value })}
                                className="pr-10"
                            />
                            <button
                                type="button"
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                onClick={() => setShow(!show)}
                                aria-label={show ? 'Ocultar contraseñas' : 'Mostrar contraseñas'}
                            >
                                {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                        </div>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="newPassword">Nueva contraseña</Label>
                        <Input
                            id="newPassword"
                            type={show ? 'text' : 'password'}
                            autoComplete="new-password"
                            value={form.newPassword}
                            onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
                        />
                        <p className="text-xs text-muted-foreground">Mínimo 8 caracteres, con al menos una letra y un número.</p>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="confirmPassword">Repetir nueva contraseña</Label>
                        <Input
                            id="confirmPassword"
                            type={show ? 'text' : 'password'}
                            autoComplete="new-password"
                            value={form.confirmPassword}
                            onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                        />
                    </div>
                    <Button type="submit" disabled={saving}>
                        {saving ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Lock className="w-4 h-4 mr-2" />}
                        Cambiar contraseña
                    </Button>
                </form>
            </CardContent>
        </Card>
    );
}
