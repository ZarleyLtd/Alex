/**
 * Resize and re-encode an image file as JPEG in the browser before upload (about 100 KB).
 * Copied from ierne-snooker's image-compress.js with Alex's targets.
 * compressImage(file, { maxWidth?, quality?, targetBytes? }) -> Promise<{ base64, mimeType, byteLength, dataUrl }>
 */
var ImageCompress = {
  DEFAULT_MAX_WIDTH: 1600,
  DEFAULT_QUALITY: 0.78,
  TARGET_BYTES: 100 * 1024,
  MIN_QUALITY: 0.3,
  MIN_WIDTH: 720,

  compressImage: function (file, options) {
    var maxWidth = (options && options.maxWidth) || this.DEFAULT_MAX_WIDTH;
    var quality = options && options.quality != null ? options.quality : this.DEFAULT_QUALITY;
    var targetBytes = (options && options.targetBytes) || this.TARGET_BYTES;
    var self = this;
    if (!file || !/^image\//.test(file.type || '')) {
      return Promise.reject(new Error('Choose an image file (JPEG, PNG or WebP).'));
    }
    return this._readFileAsDataUrl(file).then(function (dataUrl) {
      return self._compressToTarget(dataUrl, maxWidth, quality, targetBytes);
    });
  },

  _readFileAsDataUrl: function (file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(reader.error || new Error('Could not read the file')); };
      reader.readAsDataURL(file);
    });
  },

  _blobToDataUrl: function (blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || '')); };
      reader.onerror = function () { reject(reader.error || new Error('Could not encode the image')); };
      reader.readAsDataURL(blob);
    });
  },

  _loadImage: function (dataUrl) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('That file could not be opened as an image.')); };
      img.src = dataUrl;
    });
  },

  _draw: function (img, maxWidth, quality) {
    return new Promise(function (resolve, reject) {
      var scale = Math.min(1, maxWidth / (img.width || maxWidth));
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      var ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('This browser cannot compress images.'));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error('Image compression failed.'));
      }, 'image/jpeg', quality);
    });
  },

  _compressToTarget: function (dataUrl, startWidth, startQuality, targetBytes) {
    var self = this;
    return this._loadImage(dataUrl).then(function (img) {
      var widths = [startWidth, 1280, 1024, self.MIN_WIDTH];
      var qualities = [startQuality, 0.62, 0.5, 0.4, self.MIN_QUALITY];
      var best = null;
      var wi = 0;
      var qi = 0;
      function finish(blob) {
        return self._blobToDataUrl(blob).then(function (url) {
          return { base64: url.slice(url.indexOf(',') + 1), mimeType: 'image/jpeg', byteLength: blob.size, dataUrl: url };
        });
      }
      function step() {
        if (wi >= widths.length) return finish(best);
        if (qi >= qualities.length) {
          wi += 1;
          qi = 0;
          return step();
        }
        var q = qualities[qi++];
        return self._draw(img, widths[wi], q).then(function (blob) {
          if (!best || blob.size < best.size) best = blob;
          return blob.size <= targetBytes ? finish(blob) : step();
        });
      }
      return step();
    });
  }
};
