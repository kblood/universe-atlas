import * as THREE from 'three';
import { composerStorageCodec } from "./fauna-composer-storage.js";
export const COMPOSER_ARENA_ATTRIBUTES = [['position', 3], ['normal', 3], ['color', 3], ['skinWeight', 4], ['composerGloss', 1], ['coatL0', 3], ['coatL1', 3], ['coatL2', 3], ['coatSample', 4], ['composerActor', 1], ['skinIndex', 4]];
export const COMPOSER_COMPACTION_SCRATCH_BYTES = 2048;
export function composerArenaArrayType(name, packed) {
    return !packed ? (name === 'skinIndex' ? Uint16Array : Float32Array) : name === 'normal' ? Int16Array : name === 'composerGloss' || name === 'skinIndex' ? Uint8Array : composerStorageCodec(name) || name === 'composerActor' ? Uint16Array : Float32Array;
}
/** WebGL2 owns the full arena. Only bounded upload scratch stays on the CPU.
 * COPY_* bindings deliberately avoid Three's vertex-array binding state. */
export class FaunaComposerGpuBuffers {
    attributes = new Map();
    indexScratch = new Uint32Array(768);
    cpuBytes;
    gpuBytes;
    indexBuffer;
    moveBuffer;
    indexAttribute;
    disposed = false;
    gl;
    indices;
    packed;
    constructor(gl, geometry, vertices, indices, packed) {
        this.gl = gl;
        this.indices = indices;
        this.packed = packed;
        if (typeof gl.copyBufferSubData !== 'function' || typeof gl.getBufferSubData !== 'function')
            throw new Error('GPU-owned Composer arenas require WebGL2');
        let cpu = this.indexScratch.byteLength, gpu = indices * 4 + COMPOSER_COMPACTION_SCRATCH_BYTES;
        try {
            for (const [name, width] of COMPOSER_ARENA_ATTRIBUTES) {
                const ArrayType = composerArenaArrayType(name, packed), scratch = new ArrayType(128 * width), bytes = vertices * width * ArrayType.BYTES_PER_ELEMENT;
                const buffer = this.allocate(bytes), type = ArrayType === Float32Array ? gl.FLOAT : ArrayType === Int16Array ? gl.SHORT : ArrayType === Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_BYTE;
                const attribute = new THREE.GLBufferAttribute(buffer, type, width, ArrayType.BYTES_PER_ELEMENT, vertices, packed && !!composerStorageCodec(name));
                this.attributes.set(name, { buffer, attribute, ArrayType, width, scratch, bytes });
                // GLBufferAttribute is a supported renderer input but Three's default
                // BufferGeometry attribute map still declares CPU BufferAttribute only.
                geometry.setAttribute(name, attribute);
                cpu += scratch.byteLength;
                gpu += bytes;
            }
            this.indexBuffer = this.allocate(indices * 4, true);
            this.indexAttribute = new THREE.GLBufferAttribute(this.indexBuffer, gl.UNSIGNED_INT, 1, 4, indices);
            // Three supports GLBufferAttribute indices at runtime; its index type is narrower.
            geometry.setIndex(this.indexAttribute);
            this.moveBuffer = this.allocate(COMPOSER_COMPACTION_SCRATCH_BYTES);
        }
        catch (error) {
            this.dispose();
            throw error;
        }
        this.cpuBytes = cpu;
        this.gpuBytes = gpu;
    }
    allocate(bytes, index = false) {
        const gl = this.gl, target = index ? gl.ELEMENT_ARRAY_BUFFER : gl.COPY_WRITE_BUFFER;
        // Index buffers must FIRST bind as element data. Preserve both Three's VAO
        // and the default VAO's element binding, including on allocation failure.
        const vao = index ? gl.getParameter(gl.VERTEX_ARRAY_BINDING) : null;
        if (index)
            gl.bindVertexArray(null);
        const previous = gl.getParameter(index ? gl.ELEMENT_ARRAY_BUFFER_BINDING : gl.COPY_WRITE_BUFFER_BINDING);
        let buffer = null;
        try {
            buffer = gl.createBuffer();
            if (!buffer)
                throw new Error('Composer GPU buffer allocation failed');
            gl.bindBuffer(target, buffer);
            gl.bufferData(target, bytes, gl.DYNAMIC_DRAW);
            const allocated = gl.getBufferParameter(target, gl.BUFFER_SIZE);
            if (allocated !== bytes)
                throw new Error(`Composer GPU buffer storage allocation failed: requested ${bytes}, allocated ${allocated}`);
            return buffer;
        }
        catch (error) {
            if (buffer)
                gl.deleteBuffer(buffer);
            throw error;
        }
        finally {
            gl.bindBuffer(target, previous);
            if (index)
                gl.bindVertexArray(vao);
        }
    }
    scratch(name) { return this.attributes.get(name).scratch; }
    upload(name, vertex, count) {
        const gl = this.gl, a = this.attributes.get(name);
        gl.bindBuffer(gl.COPY_WRITE_BUFFER, a.buffer);
        gl.bufferSubData(gl.COPY_WRITE_BUFFER, vertex * a.width * a.ArrayType.BYTES_PER_ELEMENT, a.scratch, 0, count * a.width);
        gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
    }
    uploadIndices(index, count) {
        const gl = this.gl;
        gl.bindBuffer(gl.COPY_WRITE_BUFFER, this.indexBuffer);
        gl.bufferSubData(gl.COPY_WRITE_BUFFER, index * 4, this.indexScratch, 0, count);
        gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
    }
    clearIndices(index, count) {
        if (this.gl.isContextLost())
            return;
        this.indexScratch.fill(0);
        for (let i = 0; i < count; i += this.indexScratch.length)
            this.uploadIndices(index + i, Math.min(this.indexScratch.length, count - i));
    }
    copyVertices(source, from, to, count) {
        if (source.gl !== this.gl || source.packed !== this.packed)
            throw new Error('Composer GPU arena copy context/storage mismatch');
        const gl = this.gl, read = gl.getParameter(gl.COPY_READ_BUFFER_BINDING), write = gl.getParameter(gl.COPY_WRITE_BUFFER_BINDING);
        let failed = false, firstError;
        try {
            for (const [name, a] of this.attributes) {
                if (name === 'composerActor')
                    continue;
                const stride = a.width * a.ArrayType.BYTES_PER_ELEMENT;
                gl.bindBuffer(gl.COPY_READ_BUFFER, source.attributes.get(name).buffer);
                gl.bindBuffer(gl.COPY_WRITE_BUFFER, a.buffer);
                gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, from * stride, to * stride, count * stride);
            }
        }
        catch (error) {
            failed = true;
            firstError = error;
        }
        try {
            gl.bindBuffer(gl.COPY_READ_BUFFER, read);
        }
        catch (error) {
            if (!failed) {
                failed = true;
                firstError = error;
            }
        }
        try {
            gl.bindBuffer(gl.COPY_WRITE_BUFFER, write);
        }
        catch (error) {
            if (!failed) {
                failed = true;
                firstError = error;
            }
        }
        if (failed)
            throw firstError;
    }
    /** Overlapping VBO copies are illegal in WebGL2. Two bounded copies through
     * independent scratch implement memmove, including palette-row ownership. */
    moveVertices(from, to, count) {
        if (from === to)
            return;
        const gl = this.gl, read = gl.getParameter(gl.COPY_READ_BUFFER_BINDING), write = gl.getParameter(gl.COPY_WRITE_BUFFER_BINDING);
        const completed = [];
        const move = (a, source, destination, vertices) => {
            const stride = a.width * a.ArrayType.BYTES_PER_ELEMENT, chunk = Math.floor(COMPOSER_COMPACTION_SCRATCH_BYTES / stride);
            let copied = 0;
            const copy = (start, n, s, d) => {
                gl.bindBuffer(gl.COPY_READ_BUFFER, a.buffer);
                gl.bindBuffer(gl.COPY_WRITE_BUFFER, this.moveBuffer);
                gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, (s + start) * stride, 0, n * stride);
                gl.bindBuffer(gl.COPY_READ_BUFFER, this.moveBuffer);
                gl.bindBuffer(gl.COPY_WRITE_BUFFER, a.buffer);
                gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, 0, (d + start) * stride, n * stride);
            };
            try {
                while (copied < vertices) {
                    const n = Math.min(chunk, vertices - copied), start = destination < source ? copied : vertices - copied - n;
                    copy(start, n, source, destination);
                    copied += n;
                }
            }
            catch (error) {
                // JS/API exceptions occur before that copy writes. Restore completed
                // chunks in reverse order; a lost context has no surviving allocation.
                if (!gl.isContextLost())
                    while (copied) {
                        const n = Math.min(chunk, copied), start = destination < source ? copied - n : vertices - copied;
                        copy(start, n, destination, source);
                        copied -= n;
                    }
                throw error;
            }
        };
        try {
            for (const a of this.attributes.values()) {
                move(a, from, to, count);
                completed.push(a);
            }
        }
        catch (error) {
            if (!gl.isContextLost())
                for (const a of completed.reverse())
                    move(a, to, from, count);
            throw error;
        }
        finally {
            gl.bindBuffer(gl.COPY_READ_BUFFER, read);
            gl.bindBuffer(gl.COPY_WRITE_BUFFER, write);
        }
    }
    /** Explicit inspection only. No draw/admission/pose path performs readback. */
    read(name, vertex, count) {
        const gl = this.gl;
        if (gl.isContextLost())
            throw new Error('Composer GPU readback unavailable after context loss');
        const a = this.attributes.get(name), out = new a.ArrayType(count * a.width);
        const previous = gl.getParameter(gl.COPY_READ_BUFFER_BINDING);
        try {
            gl.bindBuffer(gl.COPY_READ_BUFFER, a.buffer);
            gl.getBufferSubData(gl.COPY_READ_BUFFER, vertex * a.width * a.ArrayType.BYTES_PER_ELEMENT, out);
            if (gl.isContextLost())
                throw new Error('Composer GPU readback unavailable after context loss');
            return out;
        }
        finally {
            gl.bindBuffer(gl.COPY_READ_BUFFER, previous);
        }
    }
    readIndices(index, count) {
        const gl = this.gl;
        if (gl.isContextLost())
            throw new Error('Composer GPU readback unavailable after context loss');
        const out = new Uint32Array(count), previous = gl.getParameter(gl.COPY_READ_BUFFER_BINDING);
        try {
            gl.bindBuffer(gl.COPY_READ_BUFFER, this.indexBuffer);
            gl.getBufferSubData(gl.COPY_READ_BUFFER, index * 4, out);
            if (gl.isContextLost())
                throw new Error('Composer GPU readback unavailable after context loss');
            return out;
        }
        finally {
            gl.bindBuffer(gl.COPY_READ_BUFFER, previous);
        }
    }
    restore() {
        if (this.disposed)
            throw new Error('Composer GPU buffers are disposed');
        // Lost-context WebGL objects are already destroyed. Passing those old
        // generation handles to deleteBuffer in a restored context is invalid.
        const pending = [];
        let index = null, move = null;
        try {
            for (const a of this.attributes.values())
                pending.push([a, this.allocate(a.bytes)]);
            index = this.allocate(this.indices * 4, true);
            move = this.allocate(COMPOSER_COMPACTION_SCRATCH_BYTES);
        }
        catch (error) {
            for (const [, buffer] of pending)
                this.gl.deleteBuffer(buffer);
            if (index)
                this.gl.deleteBuffer(index);
            if (move)
                this.gl.deleteBuffer(move);
            throw error;
        }
        // Publish a restored generation only after every buffer has real storage.
        for (const [a, buffer] of pending) {
            a.buffer = buffer;
            a.attribute.setBuffer(buffer);
            a.attribute.needsUpdate = true;
        }
        this.indexBuffer = index;
        this.indexAttribute.setBuffer(index);
        this.indexAttribute.needsUpdate = true;
        this.moveBuffer = move;
    }
    dispose() {
        if (this.disposed)
            return;
        this.disposed = true;
        // Also delete buffers never registered by a draw; geometry.dispose alone cannot.
        for (const a of this.attributes.values())
            this.gl.deleteBuffer(a.buffer);
        if (this.indexBuffer)
            this.gl.deleteBuffer(this.indexBuffer);
        if (this.moveBuffer)
            this.gl.deleteBuffer(this.moveBuffer);
    }
}
