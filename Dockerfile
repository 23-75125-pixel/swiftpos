FROM httpd:2.4-alpine

# Copy static app files into Apache web root
WORKDIR /usr/local/apache2/htdocs
COPY . .

# Enable .htaccess support and rewrite module
RUN sed -i 's/^#LoadModule rewrite_module/LoadModule rewrite_module/' /usr/local/apache2/conf/httpd.conf \
  && sed -i 's/AllowOverride None/AllowOverride All/g' /usr/local/apache2/conf/httpd.conf

# Render provides a dynamic port via $PORT; Apache must listen on it
CMD ["sh", "-c", "sed -i \"s/^Listen .*/Listen ${PORT:-10000}/\" /usr/local/apache2/conf/httpd.conf && httpd-foreground"]
