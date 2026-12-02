// Componentes comunes de la app. Toda pantalla nueva o rehecha se construye con estos.
export { Button, IconButton, type ButtonVariant } from './Button';
export { Badge, Avatar, TONOS, type Tone } from './Badge';
export { Page, PageHeader, Card, SectionTitle, KpiTile, EmptyState, Notice, type Miga } from './Layout';
export { Tabs, Segmented, type Tab } from './Tabs';
export { Drawer, Modal, Confirmar } from './Overlay';
export { SearchInput, Select, SelectConAlta, Field, TextInput, Interruptor, CAMPO } from './Fields';
export { CargandoPagina, ErrorCarga, Proximamente } from './Estados';
export { numero, euros, eurosHora, porcentaje, cantidad, fecha, fechaHora, hoyLocal, isoLocal } from './formato';
export { useAvisoSinGuardar, hayCambiosSinGuardar, confirmarSalida } from './salida';
