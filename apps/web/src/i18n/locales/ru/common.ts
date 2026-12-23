import type { common as en } from '../en/common';
import type { Translation } from '../../types';

export const common: Translation<typeof en> = {
  app: 'Solsmith',
  company: 'Martian Forge Company',
  loading: 'Загрузка…',
  mm: 'мм',
  cancel: 'Отмена',
  ok: 'OK',
  delete: 'Удалить',
  close: 'Закрыть',
  theme: { label: 'Тема', light: 'Светлая', dark: 'Тёмная', system: 'Как в системе' },
  language: { label: 'Язык' },
  nav: { mode: 'Режим', sections: 'Разделы' },
  tools: {
    drawing: { name: '2D-чертёж', description: 'Планы с размерами: фигуры, контейнеры и сваи — и разбивка свай на участке рулеткой.' },
    modeling: {
      name: '3D-модель',
      description: 'Всё что угодно в 3D из стандартных материалов или заготовки: крыша, дом, контейнер. Потом — заказ или печать.',
    },
    shop: { name: 'Магазин', description: 'Детали для площадок с контейнерами.' },
  },
  modes: { design: 'Проект', fieldwork: 'Разбивка', catalog: 'Каталог', order: 'Заказ', print: '3D-печать' },
  error: {
    title: 'На этом экране произошла ошибка',
    description:
      'Ваша работа по-прежнему сохранена на этом устройстве. Попробуйте ещё раз или откройте другой эскиз через верхнюю панель. В резервной копии — всё, что здесь сохранено.',
    retry: 'Попробовать ещё раз',
    backup: 'Скачать резервную копию',
  },
  undo: 'Отменить',
  redo: 'Повторить',
  fitDrawing: 'Показать всё',
};
