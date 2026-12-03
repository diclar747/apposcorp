import { Router } from 'express';
import { prisma } from '../utils/prisma.js';
import { authenticate, authorize, AuthRequest, getOptionalUser } from '../middleware/auth.js';
import { createCommissionForCourseSale, cancelCommissionForCourseAccess, notifyNewCommissions, auditAffiliate } from '../services/affiliateService.js';
import { ensureWallet } from '../services/userService.js';
import { sendPushToUser } from '../services/pushService.js';

const router = Router();

/**
 * Los endpoints públicos de un curso no pueden regalar el contenido de pago ni los datos de los alumnos.
 * Superadmin ve todo. El resto ve la lista de alumnos vacía y, si no está matriculado, solo las lecciones
 * de vista previa (sin video ni materiales de las demás).
 */
/** Miembro activo de Ingenio: flag de acceso o suscripción ACTIVE. */
const hasIngenioAccess = async (userId: string) => {
  const [subscription, user] = await Promise.all([
    prisma.ingenioSubscription.findUnique({ where: { userId }, select: { status: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { ingenioAccess: true } }),
  ]);
  return subscription?.status === 'ACTIVE' || !!user?.ingenioAccess;
};

const sanitizeCourseForViewer = async (course: any, req: any) => {
  const viewer = await getOptionalUser(req);
  if (viewer?.roles?.includes('superadmin')) return course;
  // Acceso: matriculado en el curso, o miembro activo de Ingenio (las pantallas de Ingenio le abren todo el contenido)
  let hasAccess = false;
  if (viewer) {
    const [enrolled, isMember] = await Promise.all([
      prisma.userCourse.findUnique({ where: { userId_courseId: { userId: viewer.userId, courseId: course.id } } }),
      hasIngenioAccess(viewer.userId),
    ]);
    hasAccess = !!enrolled || isMember;
  }
  return {
    ...course,
    userCourses: [],
    resources: hasAccess ? course.resources : [],
    modules: (course.modules || []).map((m: any) => ({
      ...m,
      lessons: (m.lessons || []).map((l: any) =>
        hasAccess || l.isPreview ? l : { ...l, videoUrl: null, resources: [] },
      ),
    })),
  };
};

// Get all courses (public gets published only, admin gets all)
router.get('/', async (req: any, res) => {
  try {
    const { category, level, search, all } = req.query;
    const viewer = await getOptionalUser(req);
    const isAdmin = !!viewer?.roles?.includes('superadmin');

    const where: any = {};

    // Solo el superadmin puede pedir también los cursos no publicados
    if (all !== 'true' || !isAdmin) {
      where.isPublished = true;
    }

    if (category) {
      where.category = category as string;
    }

    if (level) {
      where.level = level as string;
    }

    if (search) {
      where.OR = [
        { title: { contains: search as string, mode: 'insensitive' } },
        { description: { contains: search as string, mode: 'insensitive' } },
      ];
    }

    const courses = await prisma.course.findMany({
      where,
      include: {
        modules: {
          include: {
            lessons: {
              include: { resources: true },
              orderBy: { order: 'asc' },
            },
          },
          orderBy: { order: 'asc' },
        },
        resources: true,
        userCourses: {
          select: {
            id: true,
            userId: true,
            progress: true,
            status: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (isAdmin) return res.json(courses);

    // Resto: cada uno ve solo su propia matrícula, y el contenido de pago (videos y materiales)
    // únicamente si está matriculado en ese curso o es miembro activo de Ingenio.
    const isMember = viewer ? await hasIngenioAccess(viewer.userId) : false;
    res.json(courses.map((course) => {
      const ownCourses = viewer ? course.userCourses.filter((uc) => uc.userId === viewer.userId) : [];
      const hasAccess = isMember || ownCourses.length > 0;
      return {
        ...course,
        userCourses: ownCourses,
        resources: hasAccess ? course.resources : [],
        modules: course.modules.map((m) => ({
          ...m,
          lessons: m.lessons.map((l) => (hasAccess || l.isPreview ? l : { ...l, videoUrl: null, resources: [] })),
        })),
      };
    }));
  } catch (error) {
    console.error('Get courses error:', error);
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// Página pública de venta del curso: solo datos para mostrar (nada del contenido de pago ni de los alumnos)
router.get('/public/:slug', async (req, res) => {
  try {
    const course = await prisma.course.findFirst({
      where: { OR: [{ slug: String(req.params.slug) }, { id: String(req.params.slug) }], isPublished: true },
      select: {
        id: true, title: true, slug: true, description: true, shortDescription: true, coverImage: true, previewVideo: true,
        instructorName: true, category: true, level: true, price: true, comparePrice: true, duration: true,
        enrolledCount: true, rating: true, reviewCount: true,
        modules: {
          orderBy: { order: 'asc' },
          select: { id: true, title: true, lessons: { orderBy: { order: 'asc' }, select: { id: true, title: true, duration: true } } },
        },
      },
    });
    if (!course) return res.status(404).json({ error: 'Curso no encontrado' });
    res.json(course);
  } catch (error) {
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// Get course by slug (public)
router.get('/slug/:slug', async (req, res) => {
  try {
    const { slug } = req.params;

    const course = await prisma.course.findUnique({
      where: { slug },
      include: {
        modules: {
          include: {
            lessons: {
              include: { resources: true },
              orderBy: { order: 'asc' },
            },
          },
          orderBy: { order: 'asc' },
        },
        resources: true,
        userCourses: {
          select: {
            id: true,
            progress: true,
            userId: true,
            status: true,
          },
        },
      },
    });

    if (!course) {
      return res.status(404).json({ error: 'Curso no encontrado' });
    }

    res.json(await sanitizeCourseForViewer(course, req));
  } catch (error) {
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// Get my enrollments (must be before /:id to avoid Express matching "my" as :id)
router.get('/my/enrollments', authenticate, async (req: AuthRequest, res) => {
  try {
    const userCourses = await prisma.userCourse.findMany({
      where: { userId: req.user!.userId },
      include: {
        course: {
          include: {
            modules: {
              include: {
                lessons: {
                  include: { resources: true },
                  orderBy: { order: 'asc' },
                },
              },
              orderBy: { order: 'asc' },
            },
          },
        },
      },
    });

    res.json(userCourses);
  } catch (error) {
    res.status(500).json({ error: 'Error del servidor' });
  }
});


// Update lesson progress (must be before /:id to avoid Express matching "enrollment" as :id)
router.patch('/access/:accessId/progress', authenticate, async (req: AuthRequest, res) => {
  try {
    const accessId = req.params.accessId as string;
    const { lessonId, completed } = req.body;

    const userCourse = await prisma.userCourse.findUnique({
      where: { id: accessId },
    });

    if (!userCourse || userCourse.userId !== req.user!.userId) {
      return res.status(404).json({ error: 'Acceso al curso no encontrado' });
    }

    const completedLessons = new Set(userCourse.completedLessons);

    if (completed) {
      completedLessons.add(lessonId);
    } else {
      completedLessons.delete(lessonId);
    }

    const course = await prisma.course.findUnique({
      where: { id: userCourse.courseId },
      include: {
        modules: {
          include: {
            lessons: true,
          },
        },
      },
    });

    let totalLessons = 0;
    if (course?.modules) {
      for (const module of course.modules) {
        totalLessons += module.lessons?.length || 0;
      }
    }

    const progress = totalLessons > 0
      ? (completedLessons.size / totalLessons) * 100
      : 0;

    const updatedAccess = await prisma.userCourse.update({
      where: { id: accessId },
      data: {
        completedLessons: Array.from(completedLessons),
        progress,
        lastAccessedAt: new Date(),
        completedAt: progress === 100 ? new Date() : null,
      },
    });

    res.json(updatedAccess);
  } catch (error) {
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// Get course by ID (public)
router.get('/:id', async (req, res) => {
  try {
    const id = req.params.id as string;

    const course = await prisma.course.findUnique({
      where: { id },
      include: {
        modules: {
          include: {
            lessons: {
              include: { resources: true },
              orderBy: { order: 'asc' },
            },
          },
          orderBy: { order: 'asc' },
        },
        resources: true,
        userCourses: {
          include: {
            user: {
              select: { id: true, firstName: true, lastName: true, email: true, avatar: true },
            },
          },
        },
      },
    });

    if (!course) {
      return res.status(404).json({ error: 'Curso no encontrado' });
    }

    res.json(await sanitizeCourseForViewer(course, req));
  } catch (error) {
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// Create course (admin only)
router.post('/', authenticate, authorize('superadmin'), async (req: AuthRequest, res) => {
  try {
    const { title, description, shortDescription, price, category, level, instructorName, coverImage, updateYear, previewVideo, isPublished } = req.body;

    // Generate slug from title
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') + '-' + Date.now();

    // Get instructor name from current user if not provided
    const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });

    const course = await prisma.course.create({
      data: {
        title,
        slug,
        description: description || '',
        shortDescription: shortDescription || description?.substring(0, 120) || '',
        instructorId: req.user!.userId,
        instructorName: instructorName || `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || 'Admin',
        category: category || 'General',
        level: level || 'beginner',
        price: price ? Number(price) : 0,
        coverImage: coverImage || null,
        updateYear: updateYear || null,
        previewVideo: previewVideo || null,
        isPublished: isPublished ?? true,
      },
      include: {
        modules: {
          include: {
            lessons: true,
          },
        },
      },
    });

    res.status(201).json(course);
  } catch (error) {
    console.error('Create course error:', error);
    res.status(500).json({ error: 'Error al crear curso' });
  }
});

// Update course
router.put('/:id', authenticate, authorize('superadmin'), async (req: AuthRequest, res) => {
  try {
    const id = req.params.id as string;
    const { 
      title, description, shortDescription, price, comparePrice,
      category, level, instructorName, coverImage, updateYear, previewVideo, 
      isPublished, isFeatured 
    } = req.body;

    const existingCourse = await prisma.course.findUnique({ where: { id } });
    if (!existingCourse) {
      return res.status(404).json({ error: 'Curso no encontrado' });
    }

    const updateData: any = {};
    if (title !== undefined) {
      updateData.title = title;
    }
    
    if (description !== undefined) updateData.description = description;
    if (shortDescription !== undefined) updateData.shortDescription = shortDescription;
    if (price !== undefined) updateData.price = Number(price);
    if (comparePrice !== undefined) updateData.comparePrice = Number(comparePrice);
    if (category !== undefined) updateData.category = category;
    if (level !== undefined) updateData.level = level;
    if (instructorName !== undefined) updateData.instructorName = instructorName;
    if (coverImage !== undefined) updateData.coverImage = coverImage;
    if (updateYear !== undefined) updateData.updateYear = updateYear;
    if (previewVideo !== undefined) updateData.previewVideo = previewVideo;
    if (isPublished !== undefined) updateData.isPublished = isPublished;
    if (isFeatured !== undefined) updateData.isFeatured = isFeatured;

    const course = await prisma.course.update({
      where: { id },
      data: updateData,
      include: {
        modules: {
          include: {
            lessons: {
              include: { resources: true },
              orderBy: { order: 'asc' },
            },
          },
          orderBy: { order: 'asc' },
        },
        resources: true,
      },
    });

    res.json(course);
  } catch (error) {
    console.error('Update course error:', error);
    res.status(500).json({ error: 'Error al actualizar curso' });
  }
});

// Patch course
router.patch('/:id', authenticate, authorize('superadmin'), async (req: AuthRequest, res) => {
  try {
    const id = req.params.id as string;
    const { 
      title, description, shortDescription, price, comparePrice,
      category, level, instructorName, coverImage, updateYear, previewVideo, 
      isPublished, isFeatured 
    } = req.body;

    const existingCourse = await prisma.course.findUnique({ where: { id } });
    if (!existingCourse) {
      return res.status(404).json({ error: 'Curso no encontrado' });
    }

    const updateData: any = {};
    if (title !== undefined) updateData.title = title;
    if (description !== undefined) updateData.description = description;
    if (shortDescription !== undefined) updateData.shortDescription = shortDescription;
    if (price !== undefined) updateData.price = Number(price);
    if (comparePrice !== undefined) updateData.comparePrice = Number(comparePrice);
    if (category !== undefined) updateData.category = category;
    if (level !== undefined) updateData.level = level;
    if (instructorName !== undefined) updateData.instructorName = instructorName;
    if (coverImage !== undefined) updateData.coverImage = coverImage;
    if (updateYear !== undefined) updateData.updateYear = updateYear;
    if (previewVideo !== undefined) updateData.previewVideo = previewVideo;
    if (isPublished !== undefined) updateData.isPublished = isPublished;
    if (isFeatured !== undefined) updateData.isFeatured = isFeatured;

    const course = await prisma.course.update({
      where: { id },
      data: updateData,
      include: {
        modules: {
          include: {
            lessons: {
              include: { resources: true },
              orderBy: { order: 'asc' },
            },
          },
          orderBy: { order: 'asc' },
        },
        resources: true,
      },
    });

    res.json(course);
  } catch (error) {
    console.error('Patch course error:', error);
    res.status(500).json({ error: 'Error al actualizar curso' });
  }
});

// Delete course
router.delete('/:id', authenticate, authorize('superadmin'), async (req: AuthRequest, res) => {
  try {
    const id = req.params.id as string;

    // Check existence first
    const existing = await prisma.course.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: 'Curso no encontrado' });
    }

    // Deletion: Cascade on UserCourse, Module, Resource is handled by @relation(onDelete: Cascade) in schema.prisma
    await prisma.course.delete({
      where: { id },
    });

    res.json({ message: 'Curso eliminado exitosamente', id });
  } catch (error) {
    console.error('Delete course error:', error);
    res.status(500).json({ error: 'Error al eliminar el curso. Verifique si tiene dependencias activas.' });
  }
});

// ============ MODULES ============

// Add module to course
router.post('/:id/modules', authenticate, authorize('superadmin'), async (req: AuthRequest, res) => {
  try {
    const courseId = req.params.id as string;
    const { title, description } = req.body;

    // Get next order number
    const lastModule = await prisma.module.findFirst({
      where: { courseId },
      orderBy: { order: 'desc' },
    });

    const module = await prisma.module.create({
      data: {
        courseId,
        title,
        description: description || '',
        order: (lastModule?.order || 0) + 1,
      },
      include: {
        lessons: {
          include: { resources: true },
        },
      },
    });

    res.status(201).json(module);
  } catch (error) {
    console.error('Create module error:', error);
    res.status(500).json({ error: 'Error al crear módulo' });
  }
});

// Update module
router.put('/modules/:moduleId', authenticate, authorize('superadmin'), async (req: AuthRequest, res) => {
  try {
    const moduleId = req.params.moduleId as string;
    const { title, description, order } = req.body;

    const updateData: any = {};
    if (title !== undefined) updateData.title = title;
    if (description !== undefined) updateData.description = description;
    if (order !== undefined) updateData.order = order;

    const module = await prisma.module.update({
      where: { id: moduleId },
      data: updateData,
      include: {
        lessons: {
          include: { resources: true },
        },
      },
    });

    res.json(module);
  } catch (error) {
    res.status(500).json({ error: 'Error al actualizar módulo' });
  }
});

// Delete module
router.delete('/modules/:moduleId', authenticate, authorize('superadmin'), async (req: AuthRequest, res) => {
  try {
    const moduleId = req.params.moduleId as string;

    await prisma.module.delete({
      where: { id: moduleId },
    });

    res.json({ message: 'Módulo eliminado' });
  } catch (error) {
    res.status(500).json({ error: 'Error al eliminar módulo' });
  }
});

// ============ LESSONS / MATERIALS ============

// Add lesson/material to module
router.post('/modules/:moduleId/lessons', authenticate, authorize('superadmin'), async (req: AuthRequest, res) => {
  try {
    const moduleId = req.params.moduleId as string;
    const { title, description, videoUrl, duration, isPreview } = req.body;

    // Get next order number
    const lastLesson = await prisma.lesson.findFirst({
      where: { moduleId },
      orderBy: { order: 'desc' },
    });

    const lesson = await prisma.lesson.create({
      data: {
        moduleId,
        title,
        description: description || '',
        videoUrl: videoUrl || null,
        duration: duration || 0,
        order: (lastLesson?.order || 0) + 1,
        isPreview: isPreview || false,
      },
      include: { resources: true },
    });

    res.status(201).json(lesson);
  } catch (error) {
    console.error('Create lesson error:', error);
    res.status(500).json({ error: 'Error al crear lección' });
  }
});

// Update lesson
router.put('/lessons/:lessonId', authenticate, authorize('superadmin'), async (req: AuthRequest, res) => {
  try {
    const lessonId = req.params.lessonId as string;
    const { title, description, videoUrl, duration, order, isPreview } = req.body;

    const updateData: any = {};
    if (title !== undefined) updateData.title = title;
    if (description !== undefined) updateData.description = description;
    if (videoUrl !== undefined) updateData.videoUrl = videoUrl;
    if (duration !== undefined) updateData.duration = duration;
    if (order !== undefined) updateData.order = order;
    if (isPreview !== undefined) updateData.isPreview = isPreview;

    const lesson = await prisma.lesson.update({
      where: { id: lessonId },
      data: updateData,
      include: { resources: true },
    });

    res.json(lesson);
  } catch (error) {
    res.status(500).json({ error: 'Error al actualizar lección' });
  }
});

// Delete lesson
router.delete('/lessons/:lessonId', authenticate, authorize('superadmin'), async (req: AuthRequest, res) => {
  try {
    const lessonId = req.params.lessonId as string;

    await prisma.lesson.delete({
      where: { id: lessonId },
    });

    res.json({ message: 'Lección eliminada' });
  } catch (error) {
    res.status(500).json({ error: 'Error al eliminar lección' });
  }
});

// ============ RESOURCES (PDF, Images, YouTube) ============

// Add resource to a lesson or course
router.post('/resources', authenticate, authorize('superadmin'), async (req: AuthRequest, res) => {
  try {
    const { courseId, lessonId, title, type, url } = req.body;

    const resource = await prisma.resource.create({
      data: {
        courseId: courseId || null,
        lessonId: lessonId || null,
        title,
        type, // 'pdf', 'image', 'video', 'link'
        url,
      },
    });

    res.status(201).json(resource);
  } catch (error) {
    console.error('Create resource error:', error);
    res.status(500).json({ error: 'Error al crear recurso' });
  }
});

// Delete resource
router.delete('/resources/:resourceId', authenticate, authorize('superadmin'), async (req: AuthRequest, res) => {
  try {
    const resourceId = req.params.resourceId as string;

    await prisma.resource.delete({
      where: { id: resourceId },
    });

    res.json({ message: 'Recurso eliminado' });
  } catch (error) {
    res.status(500).json({ error: 'Error al eliminar recurso' });
  }
});

// ============ ENROLLMENTS ============

// Get enrollments for a course (admin)
router.get('/:id/access', authenticate, authorize('superadmin'), async (req: AuthRequest, res) => {
  try {
    const courseId = req.params.id as string;

    const userCourses = await prisma.userCourse.findMany({
      where: { courseId },
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true, email: true, avatar: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(userCourses);
  } catch (error) {
    res.status(500).json({ error: 'Error del servidor' });
  }
});

// Assign user to course (admin)
router.post('/:id/assign', authenticate, authorize('superadmin'), async (req: AuthRequest, res) => {
  try {
    const courseId = req.params.id as string;
    const { userId } = req.body;

    // Check course exists
    const course = await prisma.course.findUnique({ where: { id: courseId } });
    if (!course) {
      return res.status(404).json({ error: 'Curso no encontrado' });
    }

    // Check user exists
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }

    // Check if already has access
    const existing = await prisma.userCourse.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });

    if (existing) {
      return res.status(400).json({ error: 'El usuario ya tiene acceso a este curso' });
    }

    // Create access and activate ingenio access
    const [userCourse] = await prisma.$transaction([
      prisma.userCourse.create({
        data: { userId, courseId, status: 'active' },
        include: {
          user: {
            select: { id: true, firstName: true, lastName: true, email: true, avatar: true },
          },
        },
      }),
      prisma.course.update({
        where: { id: courseId },
        data: { enrolledCount: { increment: 1 } },
      }),
      prisma.user.update({
        where: { id: userId },
        data: { ingenioAccess: true },
      }),
    ]);

    res.status(201).json(userCourse);
  } catch (error) {
    console.error('Assign user error:', error);
    res.status(500).json({ error: 'Error al asignar usuario' });
  }
});

// Reembolso (admin): devuelve a la billetera lo que el alumno pagó, quita el acceso y revierte la comisión del afiliado o tutor
router.post('/:id/access/:accessId/refund', authenticate, authorize('superadmin'), async (req: AuthRequest, res) => {
  try {
    const accessId = req.params.accessId as string;
    const userCourse = await prisma.userCourse.findUnique({ where: { id: accessId }, include: { course: { select: { id: true, title: true } } } });
    if (!userCourse || userCourse.courseId !== req.params.id) return res.status(404).json({ error: 'Acceso no encontrado' });

    const result = await prisma.$transaction(async (tx) => {
      // La compra: por la matrícula (compras nuevas) o, en las anteriores, por el título del curso
      const purchases = await tx.transaction.findMany({
        where: { userId: userCourse.userId, type: 'purchase', status: 'completed', description: `Compra del curso: ${userCourse.course.title}` },
        orderBy: { createdAt: 'desc' },
        take: 5,
      });
      const purchase = purchases.find((p) => (p.metadata as any)?.userCourseId === accessId) ?? purchases.find((p) => !(p.metadata as any)?.userCourseId);
      if (!purchase) return { error: 'Este acceso no se compró con la billetera (lo asignó el administrador o viene de la suscripción): no hay nada que reembolsar. Podés quitar el acceso.' };

      const already = await tx.transaction.findFirst({ where: { type: 'refund', metadata: { path: ['purchaseTxId'], equals: purchase.id } } });
      if (already) return { error: 'Esta compra ya fue reembolsada' };

      const amount = Math.abs(purchase.amount);
      const wallet = await ensureWallet(userCourse.userId, tx);
      await tx.wallet.update({ where: { id: wallet.id }, data: { balance: { increment: amount }, totalIn: { increment: amount } } });
      await tx.transaction.create({
        data: {
          walletId: wallet.id,
          userId: userCourse.userId,
          type: 'refund',
          amount,
          description: `Reembolso del curso: ${userCourse.course.title}`,
          status: 'completed',
          metadata: { purchaseTxId: purchase.id, courseId: userCourse.courseId, userCourseId: accessId },
        },
      });
      await cancelCommissionForCourseAccess(tx, accessId, 'Curso reembolsado');
      await tx.userCourse.delete({ where: { id: accessId } });
      await tx.course.update({ where: { id: userCourse.courseId }, data: { enrolledCount: { decrement: 1 } } });
      return { amount };
    });

    if ('error' in result) return res.status(400).json({ error: result.error });
    await auditAffiliate(req.user!.userId, 'course.refund', 'course', userCourse.courseId, { userId: userCourse.userId, amount: result.amount });
    sendPushToUser(userCourse.userId, {
      title: 'Te reembolsamos un curso',
      body: `Se devolvieron Gs. ${result.amount.toLocaleString('es-PY')} a tu billetera por "${userCourse.course.title}".`,
      url: '/app/wallet',
      tag: 'refund',
    }).catch(() => {});
    res.json({ refunded: result.amount });
  } catch (error) {
    console.error('Refund course error:', error);
    res.status(500).json({ error: 'Error al reembolsar' });
  }
});

// Remove access (admin)
router.delete('/:id/access/:accessId', authenticate, authorize('superadmin'), async (req: AuthRequest, res) => {
  try {
    const accessId = req.params.accessId as string;

    const userCourse = await prisma.userCourse.findUnique({ where: { id: accessId } });
    if (!userCourse) {
      return res.status(404).json({ error: 'Acceso no encontrado' });
    }

    await prisma.$transaction(async (tx) => {
      // Si el acceso se quita (reembolso/anulación), la comisión de afiliado de esa matrícula se anula o se revierte
      await cancelCommissionForCourseAccess(tx, accessId, 'Acceso al curso quitado');
      await tx.userCourse.delete({ where: { id: accessId } });
      await tx.course.update({
        where: { id: userCourse.courseId },
        data: { enrolledCount: { decrement: 1 } },
      });
    });

    res.json({ message: 'Acceso eliminado' });
  } catch (error) {
    res.status(500).json({ error: 'Error al eliminar inscripción' });
  }
});

// Enroll in course (user self-enroll for free courses or paid)
router.post('/:id/enroll', authenticate, async (req: AuthRequest, res) => {
  try {
    const id = req.params.id as string;

    const course = await prisma.course.findUnique({
      where: { id },
    });

    if (!course) {
      return res.status(404).json({ error: 'Curso no encontrado' });
    }

    // Check if already has access
    const existingAccess = await prisma.userCourse.findUnique({
      where: {
        userId_courseId: {
          userId: req.user!.userId,
          courseId: id,
        },
      },
    });

    if (existingAccess) {
      return res.status(400).json({ error: 'Ya tienes acceso a este curso' });
    }

    // Check if user has ACTIVE subscription
    const subscription = await prisma.ingenioSubscription.findUnique({
      where: { userId: req.user!.userId }
    });

    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      select: { ingenioAccess: true }
    });

    const isInternalFree = subscription?.status === 'ACTIVE' || user?.ingenioAccess || req.user?.roles.includes('superadmin');

    // If course is paid and user doesn't have active sub, check wallet
    if (course.price > 0 && !isInternalFree) {
      const wallet = await prisma.wallet.findUnique({
        where: { userId: req.user!.userId },
      });

      if (!wallet || wallet.balance < course.price) {
        return res.status(400).json({ error: 'Saldo insuficiente' });
      }

      // Process payment
      const userCourse = await prisma.$transaction(async (tx) => {
        await tx.wallet.update({
          where: { id: wallet.id },
          data: {
            balance: { decrement: course.price },
            totalOut: { increment: course.price },
          },
        });

        const purchaseTx = await tx.transaction.create({
          data: {
            walletId: wallet.id,
            userId: req.user!.userId,
            type: 'purchase',
            amount: -course.price,
            description: `Compra del curso: ${course.title}`,
            status: 'completed',
            metadata: { courseId: id },
          },
        });

        await tx.course.update({
          where: { id },
          data: { enrolledCount: { increment: 1 } },
        });

        const created = await tx.userCourse.create({
          data: {
            userId: req.user!.userId,
            courseId: id,
            status: 'active',
          },
        });

        // El pago queda ligado a la matrícula: así un reembolso sabe cuánto y a quién devolver
        await tx.transaction.update({ where: { id: purchaseTx.id }, data: { metadata: { courseId: id, userCourseId: created.id } } });

        // Si llegó por el enlace de un afiliado, se genera su comisión (pendiente hasta que termine la garantía)
        const commission = await createCommissionForCourseSale(tx, {
          userCourseId: created.id,
          buyerId: req.user!.userId,
          visitorId: typeof req.body?.visitorId === 'string' ? req.body.visitorId.slice(0, 64) : null,
          course,
          amountPaid: course.price,
        });
        return { created, commission };
      });

      if (userCourse.commission) notifyNewCommissions([userCourse.commission]);
      return res.status(201).json(userCourse.created);
    } else {
      // Free course, just enroll
      await prisma.course.update({
        where: { id },
        data: { enrolledCount: { increment: 1 } },
      });

      const userCourse = await prisma.userCourse.create({
        data: {
          userId: req.user!.userId,
          courseId: id,
          status: 'active',
        },
      });

      return res.status(201).json(userCourse);
    }
  } catch (error) {
    console.error('Enroll error:', error);
    res.status(500).json({ error: 'Error al inscribirse' });
  }
});

// Request access to course (user)
router.post('/:id/request', authenticate, async (req: AuthRequest, res) => {
  try {
    const courseId = req.params.id as string;
    const userId = req.user!.userId;

    // Check course exists
    const course = await prisma.course.findUnique({ where: { id: courseId } });
    if (!course) {
      return res.status(404).json({ error: 'Curso no encontrado' });
    }

    // Check if already has access
    const existing = await prisma.userCourse.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
    if (existing) {
      return res.status(400).json({ error: 'Ya tienes acceso a este curso' });
    }

    // Create a notification for the admin
    const user = await prisma.user.findUnique({ where: { id: userId } });

    // Find admin users
    const admins = await prisma.user.findMany({
      where: { roles: { has: 'superadmin' } },
      select: { id: true },
    });

    // Create notification for each admin
    for (const admin of admins) {
      await prisma.notification.create({
        data: {
          userId: admin.id,
          type: 'system',
          title: 'Solicitud de acceso a curso',
          message: `${user?.firstName} ${user?.lastName} solicita acceso al curso "${course.title}"`,
          actionUrl: `/admin/cursos?assign=${courseId}&user=${userId}`,
        },
      });
    }

    res.json({ message: 'Solicitud enviada al administrador' });
  } catch (error) {
    console.error('Request access error:', error);
    res.status(500).json({ error: 'Error al enviar solicitud' });
  }
});

export default router;
