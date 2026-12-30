/**
 * InfoVial - canonical plan catalog for the public pages.
 *
 * Mirrors the rows seeded in supabase/migrations/20261230000001_commercial_platform.sql
 * (public.plans). The database is the source of truth for limits and gating;
 * keep both in sync when prices change. See docs/E5-estimacion-costos.md.
 */
(function () {
    'use strict';

    window.INFOVIAL_PLANS = Object.freeze([
        Object.freeze({
            id: 'free',
            nombre: 'Gratis',
            descripcion: 'Tu perfil de emergencia digital, accesible por QR o enlace sin costo.',
            precioAnual: 0,
            precioNota: 'Sin tarjeta. Para siempre.',
            cta: 'Comenzar gratis',
            href: '/step1.html',
            destacado: false,
            features: Object.freeze([
                '1 perfil de emergencia',
                'QR digital con el logo de InfoVial',
                'Acceso sin contraseña (enlace mágico)',
                'Vista SOS pública'
            ])
        }),
        Object.freeze({
            id: 'individual',
            nombre: 'Individual',
            descripcion: 'Un perfil titular con su kit físico de emergencia enviado a domicilio.',
            precioAnual: 49900,
            precioNota: 'COP / año. Incluye 1 kit físico y envío nacional.',
            cta: 'Elegir Individual',
            href: '/checkout?plan=individual',
            destacado: false,
            features: Object.freeze([
                '1 perfil titular',
                'Kit físico: llavero QR, tarjeta y adhesivo laminado',
                'Envío nacional incluido',
                'Soporte por correo electrónico'
            ])
        }),
        Object.freeze({
            id: 'familiar',
            nombre: 'Familiar',
            descripcion: 'Protege a todo tu núcleo: menores, adultos mayores y mascotas.',
            precioAnual: 149900,
            precioNota: 'COP / año. Hasta 5 personas y 2 mascotas.',
            cta: 'Elegir Familiar',
            href: '/checkout?plan=familiar',
            destacado: true,
            features: Object.freeze([
                'Hasta 5 perfiles humanos',
                'Hasta 2 perfiles de mascotas',
                '2 kits físicos incluidos (titular + acompañante)',
                'Kits adicionales con precio preferencial',
                'Panel de grupo con perfiles independientes',
                'Soporte prioritario'
            ])
        }),
        Object.freeze({
            id: 'empresarial',
            nombre: 'Empresarial',
            descripcion: 'Dashboard corporativo para equipos en calle, conductores y personal operativo.',
            precioAnual: null,
            precioDesde: 24000,
            precioNota: 'COP / persona / año. Mínimo 20 colaboradores (desde $480.000 COP/año). El valor por persona varía entre $24.000 y $39.000 según volumen.',
            cta: 'Cotizar plan empresarial',
            href: '/checkout?plan=empresarial',
            destacado: false,
            features: Object.freeze([
                'Panel corporativo de colaboradores',
                'Perfiles según contrato (sin límite fijo)',
                'Organización por área o departamento',
                'Onboarding asistido',
                'Facturación anual B2B',
                'Kits físicos opcionales por colaborador'
            ])
        })
    ]);

    window.formatCop = function (value) {
        var n = Number(value) || 0;
        return '$' + n.toLocaleString('es-CO', { maximumFractionDigits: 0 });
    };
})();
