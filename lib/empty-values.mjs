// Canonical JSON columns in NEW allocations; no retrospective legacy-row repair.
import { z } from 'zod';
const json = z.json();
export function encodeJsonColumn(value) {
    return value === undefined ? null : JSON.stringify(json.parse(value));
}
export function decodeJsonColumn(value) {
    return json.parse(typeof value === 'string' ? JSON.parse(value) : value);
}
export function shouldImportMetaValue(value, fieldType) {
    if (value === undefined) {
        return false;
    }
    if (value === null) {
        return fieldType === 'json';
    }
    if (value === '') {
        return ['json', 'string', 'text', 'url'].includes(fieldType);
    }
    return true;
}
