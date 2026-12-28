import { Request, Response, NextFunction } from 'express';
import { prisma } from '../utils/prisma.js';
import { getOptionalUser } from './auth.js';

export const checkMaintenanceMode = async (req: Request, res: Response, next: NextFunction) => {
    try {
        // Skip maintenance check for critical routes
        const skipPaths = [
            '/api/settings/public',
            '/api/auth',
            '/api/health',
            '/api/setup'
        ];

        if (skipPaths.some(path => req.path.startsWith(path))) {
            return next();
        }

        const maintenanceSetting = await prisma.systemSetting.findUnique({
            where: { key: 'maintenance_mode' }
        });

        if (maintenanceSetting?.value === 'true') {
            // Solo el superadmin sigue entrando (con sus roles actuales, no los que tenía al iniciar sesión)
            const user = await getOptionalUser(req);
            if (user?.roles.includes('superadmin')) return next();

            return res.status(503).json({
                error: 'MAINTENANCE_MODE',
                message: 'El sistema se encuentra en mantenimiento. Por favor, intente más tarde.'
            });
        }

        next();
    } catch (error) {
        console.error('Maintenance check error:', error);
        next();
    }
};
