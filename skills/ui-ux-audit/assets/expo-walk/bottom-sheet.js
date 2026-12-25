// @gorhom/bottom-sheet as a window that is open or closed. Its own stand-in shows the content always and opens nothing.
const React = require('react'), { Modal } = require('react-native');
const sheet = (modal) => React.forwardRef(function Sheet({ index = 0, children, onChange, onClose, onDismiss }, ref) {
  const [state, set] = React.useState({ open: !modal && index >= 0 });
  const show = (data) => { set({ open: true, data }); onChange?.(0); }, hide = () => { set({ open: false }); onChange?.(-1); onClose?.(); onDismiss?.(); };
  React.useImperativeHandle(ref, () => ({ present: show, expand: show, collapse: show, snapToPosition: show, snapToIndex: (at) => (at < 0 ? hide() : show()), close: hide, forceClose: hide, dismiss: hide }));
  return React.createElement(Modal, { visible: state.open, onRequestClose: hide }, typeof children === 'function' ? children({ data: state.data }) : children);
});
module.exports = { ...require('@gorhom/bottom-sheet/mock'), __esModule: true, default: sheet(false), BottomSheetModal: sheet(true) };
