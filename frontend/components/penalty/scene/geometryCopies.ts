import * as THREE from "three";

type VertexAttribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

/**
 * Copies geometries without copying their numbers: every object is new (geometry, attributes, index), only the arrays are
 * the same. three.js keeps track of what is on the GPU by these objects, so disposing a copy never frees what the source
 * uses, whoever draws them. What several geometries have in common is copied once for all of them.
 */
export function createGeometryCopier(): (source: THREE.BufferGeometry) => THREE.BufferGeometry {
  const attributeCopies = new Map<VertexAttribute, VertexAttribute>();
  const interleavedCopies = new Map<THREE.InterleavedBuffer, THREE.InterleavedBuffer>();

  function copyInterleavedBuffer(source: THREE.InterleavedBuffer): THREE.InterleavedBuffer {
    const existingCopy = interleavedCopies.get(source);
    if (existingCopy) return existingCopy;
    const copy = new THREE.InterleavedBuffer(source.array, source.stride).setUsage(source.usage);
    interleavedCopies.set(source, copy);
    return copy;
  }

  function createAttribute(source: VertexAttribute): VertexAttribute {
    if (source instanceof THREE.InterleavedBufferAttribute) {
      return new THREE.InterleavedBufferAttribute(copyInterleavedBuffer(source.data), source.itemSize, source.offset, source.normalized);
    }
    const copy = new THREE.BufferAttribute(source.array, source.itemSize, source.normalized).setUsage(source.usage);
    copy.gpuType = source.gpuType;
    return copy;
  }

  function copyAttribute<Attribute extends VertexAttribute>(source: Attribute): Attribute {
    const copy = attributeCopies.get(source) ?? createAttribute(source);
    attributeCopies.set(source, copy);
    return copy as Attribute;
  }

  return (source) => {
    const copy = new THREE.BufferGeometry();
    if (source.index) copy.setIndex(copyAttribute(source.index));
    for (const [name, attribute] of Object.entries(source.attributes)) copy.setAttribute(name, copyAttribute(attribute));
    for (const [name, attributes] of Object.entries(source.morphAttributes)) {
      copy.morphAttributes[name as keyof typeof source.morphAttributes] = attributes.map((attribute) => copyAttribute(attribute));
    }
    copy.morphTargetsRelative = source.morphTargetsRelative;
    for (const { start, count, materialIndex } of source.groups) copy.addGroup(start, count, materialIndex);
    copy.setDrawRange(source.drawRange.start, source.drawRange.count);
    copy.boundingBox = source.boundingBox?.clone() ?? null;
    copy.boundingSphere = source.boundingSphere?.clone() ?? null;
    return copy;
  };
}
