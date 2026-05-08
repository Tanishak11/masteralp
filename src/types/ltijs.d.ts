/**
 * Phase 17 — minimal type shim for `ltijs`.
 *
 * `ltijs` ships JS-only and has no @types/ltijs. We need just enough
 * surface area for the catch-all LTI route + provisioning hook. The
 * runtime shapes are well-defined by the LTI 1.3 spec; this shim
 * reflects what we actually call.
 */
declare module "ltijs" {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const Provider: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const _default: { Provider: any };
  export default _default;
  export { Provider };
}
