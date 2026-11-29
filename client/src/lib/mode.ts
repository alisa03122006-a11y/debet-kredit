/**
 * Сборка «только одиночная игра» (npm run build:solo): работает без сервера,
 * подходит для любого статического хостинга и для открытия по ссылке.
 */
export const SOLO_ONLY = import.meta.env.VITE_SOLO_ONLY === 'true';
