import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import BinIcon from './BinIcon.jsx';
import { genreLabels } from '../lib/media.js';

/**
 * What to get to next: an ordered list that never touches the board. The top
 * one is drawn large, because "what now?" should be answered at a glance.
 */
export default function NextView({ items, config, onReorder, onDone, onOpen, onRemove, onAdd, importing }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  if (items.length === 0) {
    return (
      <div className="empty">
        <h2>Nothing lined up</h2>
        <p>{config.next.empty}</p>
        <button type="button" className="btn btn--primary btn--lg" onClick={onAdd} disabled={importing}>Add {config.Item}</button>
      </div>
    );
  }

  const ids = items.map((item) => item.id);
  function handleDragEnd({ active, over }) {
    if (!over || active.id === over.id) return;
    onReorder(arrayMove(items, ids.indexOf(active.id), ids.indexOf(over.id)));
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ol className="next" aria-label={config.next.label}>
          {items.map((item, index) => (
            <NextRow key={item.id} item={item} index={index} config={config} onDone={onDone} onOpen={onOpen} onRemove={onRemove} />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function NextRow({ item, index, config, onDone, onOpen, onRemove }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  const details = [item.releaseYear, genreLabels(config, item.genres).slice(0, 3).join(', ')].filter(Boolean).join(' · ');
  return (
    <li
      ref={setNodeRef}
      className={`next__row${index === 0 ? ' next__row--first' : ''}${isDragging ? ' is-dragging' : ''}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <button ref={setActivatorNodeRef} type="button" className="next__grip" aria-label={`Move ${item.title}`} title="Drag to reorder" {...attributes} {...listeners}>
        <GripIcon />
      </button>
      <span className="next__number" aria-hidden="true">{index + 1}</span>
      <button type="button" className="next__cover" onClick={() => onOpen(item.id)} aria-label={`Open ${item.title}`}>
        {item.mainImage ? <img src={window.api.imageUrl(item.mainImage)} alt="" draggable="false" /> : null}
      </button>
      <div className="next__text">
        <strong>{item.title}</strong>
        {details ? <span className="next__details">{details}</span> : null}
      </div>
      <button type="button" className={`btn ${index === 0 ? 'btn--primary' : 'btn--ghost'}`} onClick={() => onDone(item.id)}>{config.next.done}</button>
      <button type="button" className="next__remove" onClick={() => onRemove([item.id])} aria-label={`Remove ${item.title} from ${config.next.label}`} title="Remove"><BinIcon /></button>
    </li>
  );
}

function GripIcon() {
  return (
    <svg width="12" height="18" viewBox="0 0 12 18" fill="currentColor" aria-hidden="true">
      {[3, 9, 15].flatMap((y) => [3, 9].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.5" />))}
    </svg>
  );
}
